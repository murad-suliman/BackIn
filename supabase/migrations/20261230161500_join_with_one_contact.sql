-- After the first trial: the join form has two fields, full name and "mobile or email". A customer has the one
-- contact they confirmed, so there are no unconfirmed numbers any more.

alter table public.customers rename column first_name to full_name;
alter table public.customers
  drop constraint customers_contact_confirmed,
  drop column phone_confirmed, -- and with it the partial index customers_by_phone
  alter column phone drop not null;
update public.customers set phone = null where channel = 'email';
alter table public.customers add constraint customers_one_contact check (
  (channel = 'whatsapp' and phone is not null and email is null) or (channel = 'email' and email is not null and phone is null)
);
create unique index customers_by_phone on public.customers (shop_id, phone) where phone is not null;

drop function public.complete_join(text, text, text, text, text, text);
drop function public.card_page(text);
drop function private.holds(text, text);

-- True when the caller is signed in with this number or email, which takes a code sent to it.
create function private.holds(p_contact text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users where id = auth.uid() and (
    (phone_confirmed_at is not null and '+' || phone = p_contact)
    or (email_confirmed_at is not null and lower(email) = p_contact)))
$$;

-- p_contact is a number like +353… or a lower-case email. p_wording is null when the box was left empty.
create function public.complete_join(p_code text, p_name text, p_contact text, p_wording text, p_wording_version text)
returns table (view_token text, is_new boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_shop uuid := (select id from public.shops where join_code = p_code);
  v_program public.programs := private.current_program(v_shop);
  v_is_email boolean := p_contact like '%@%';
  v_customer uuid;
  v_new boolean := false;
begin
  if v_program.id is null then
    raise exception 'not_available' using errcode = 'P0001';
  end if;
  if not private.holds(p_contact) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  perform 1 from public.shops where id = v_shop for update; -- a double submit waits here and finds the first card

  select id into v_customer from public.customers c where c.shop_id = v_shop
    and case when v_is_email then c.email = p_contact else c.phone = p_contact end;
  if v_customer is null then
    v_new := true;
    insert into public.customers (shop_id, full_name, channel, phone, email)
      values (v_shop, btrim(p_name), case when v_is_email then 'email' else 'whatsapp' end,
        case when not v_is_email then p_contact end, case when v_is_email then p_contact end)
      returning id into v_customer;
    insert into public.cards (shop_id, customer_id, program_id) values (v_shop, v_customer, v_program.id);
    perform private.log(v_shop, 'customer.joined', jsonb_build_object('customer_id', v_customer), 'Customer');
  end if;
  if p_wording is not null then
    insert into public.consents (shop_id, customer_id, agreed, wording, wording_version, contact, method)
      values (v_shop, v_customer, true, p_wording, p_wording_version, p_contact, 'join form');
    update public.customers set reminders = true where id = v_customer;
  end if;
  perform private.drop_code_account();
  return query select c.view_token, v_new from public.cards c where c.shop_id = v_shop and c.customer_id = v_customer;
end $$;

create function public.card_page(p_token text) returns table (shop_name text, color text, join_code text, name text,
  stamps int, stamps_needed int, reward text, scan_code text, reminders boolean, channel text)
language sql stable security definer set search_path = '' as $$
  select s.name, s.color, s.join_code, u.full_name, c.stamps, p.stamps_needed, p.reward, c.scan_code, u.reminders, u.channel
  from public.cards c
  join public.shops s on s.id = c.shop_id
  join public.customers u on u.id = c.customer_id
  join public.programs p on p.id = c.program_id
  where c.view_token = p_token
$$;

create or replace function public.delete_customer(p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.customers;
begin
  select u.* into v from public.cards c join public.customers u on u.id = c.customer_id
    where c.view_token = p_token for update of u;
  if v.id is null or not private.holds(coalesce(v.email, v.phone)) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  delete from public.customers where id = v.id; -- cards and consents go with it
  delete from public.code_requests where shop_id = v.shop_id and contact = coalesce(v.email, v.phone);
  perform private.log(v.shop_id, 'customer.deleted', '{}', 'Customer');
  perform private.drop_code_account();
end $$;

grant execute on function public.card_page(text) to anon, authenticated;
grant execute on function public.complete_join(text, text, text, text, text) to authenticated;
