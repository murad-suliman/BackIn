-- An optional birthday for offers that come later: day and month only. The year is always 2000, so no age is stored.
alter table public.customers add column birthday date constraint customers_birthday_has_no_year
  check (birthday between '2000-01-01' and '2000-12-31');

drop function public.complete_join(text, text, text, text, text);
drop function public.card_page(text);

-- The birthday is saved with the first join only: a later one never changes it.
-- p_contact is a number like +353… or a lower-case email. p_wording is null when the box was left empty.
create function public.complete_join(p_code text, p_name text, p_contact text, p_wording text, p_wording_version text,
  p_birthday date default null)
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
    insert into public.customers (shop_id, full_name, channel, phone, email, birthday)
      values (v_shop, btrim(p_name), case when v_is_email then 'email' else 'whatsapp' end,
        case when not v_is_email then p_contact end, case when v_is_email then p_contact end, p_birthday)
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
  stamps int, stamps_needed int, reward text, scan_code text, reminders boolean, channel text,
  birthday date)
language sql stable security definer set search_path = '' as $$
  select s.name, s.color, s.join_code, u.full_name, c.stamps, p.stamps_needed, p.reward, c.scan_code, u.reminders, u.channel,
    u.birthday
  from public.cards c
  join public.shops s on s.id = c.shop_id
  join public.customers u on u.id = c.customer_id
  join public.programs p on p.id = c.program_id
  where c.view_token = p_token
$$;

grant execute on function public.card_page(text) to anon, authenticated;
grant execute on function public.complete_join(text, text, text, text, text, date) to authenticated;
