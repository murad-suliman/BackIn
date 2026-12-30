-- Phase 2: a customer joins from the shop's QR code and gets a card in the browser.
--
-- Customers have no account. Supabase Auth only proves that they hold a number or an email: the account it needs
-- for that is deleted in the same transaction that creates the card. After that, the card opens by its secret link.

-- Offer ----------------------------------------------------------------------------------------------------

alter table public.shops
  -- In the QR code and public. Random, so shops cannot be listed by guessing, and it survives a change of name.
  add column join_code text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 12),
  add column color text not null default '#12265a' check (color ~ '^#[0-9a-f]{6}$');

-- One row per version. A card points at the version it started with, so a change never touches it.
create table public.programs (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  version int not null,
  stamps_needed smallint not null check (stamps_needed between 3 and 12),
  reward private.label not null,
  created_at timestamptz not null default now(),
  unique (shop_id, version),
  unique (shop_id, id)
);

-- Customers ------------------------------------------------------------------------------------------------

alter table public.customers
  -- Where codes and reminders go. Adding 'sms' later means changing this check, not the rows.
  add column channel text not null default 'whatsapp' check (channel in ('whatsapp', 'email')),
  add column email text check (email = lower(email) and char_length(email) <= 254),
  add column phone_confirmed boolean not null default true,
  add column reminders boolean not null default false,
  add constraint customers_contact_confirmed check (
    (channel = 'whatsapp' and phone_confirmed and email is null) or (channel = 'email' and email is not null and not phone_confirmed)
  ),
  drop constraint customers_shop_id_phone_key;
alter table public.customers alter column channel drop default, alter column phone_confirmed drop default;
-- An unconfirmed number must not block, or open, the card of the person who really has it.
create unique index customers_by_phone on public.customers (shop_id, phone) where phone_confirmed;
create unique index customers_by_email on public.customers (shop_id, email) where email is not null;

create table public.cards (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null,
  customer_id uuid not null,
  program_id uuid not null,
  stamps smallint not null default 0 check (stamps >= 0),
  -- Opens the card page. Kept readable because joining again must return the same link. Granted to nobody.
  view_token text not null unique default gen_random_uuid()::text,
  -- Inside the personal QR code. Separate, so whoever scans it cannot open the card page.
  scan_code text not null unique default upper(replace(gen_random_uuid()::text, '-', '')),
  created_at timestamptz not null default now(),
  unique (shop_id, customer_id),
  foreign key (shop_id, customer_id) references public.customers (shop_id, id) on delete cascade,
  foreign key (shop_id, program_id) references public.programs (shop_id, id)
);

-- Proof of consent. Rows are only added, so the history stays until the customer is deleted.
create table public.consents (
  id bigint generated always as identity primary key,
  shop_id uuid not null,
  customer_id uuid not null,
  agreed boolean not null,
  wording text not null check (char_length(wording) between 1 and 500),
  wording_version text not null check (char_length(wording_version) between 1 and 20),
  contact text not null,
  method text not null check (method in ('join form', 'card page')),
  created_at timestamptz not null default now(),
  foreign key (shop_id, customer_id) references public.customers (shop_id, id) on delete cascade
);
create index consents_by_customer on public.consents (shop_id, customer_id, id);

-- Who just asked for a code. Limits abuse, and tells the auth hook which numbers may sign up. Emptied after a day.
create table public.code_requests (
  id bigint generated always as identity primary key,
  shop_id uuid not null references public.shops (id) on delete cascade,
  contact text not null,
  created_at timestamptz not null default now()
);
create index code_requests_by_shop on public.code_requests (shop_id, created_at);
create index code_requests_by_contact on public.code_requests (contact, created_at);

alter table public.programs enable row level security;
alter table public.cards enable row level security;
alter table public.consents enable row level security;
alter table public.code_requests enable row level security; -- no policy and no grant: functions only

create policy "staff read the offer" on public.programs for select to authenticated
  using (shop_id in (select private.my_shops()));
create policy "owners read cards" on public.cards for select to authenticated
  using (shop_id in (select private.my_shops('owner')));
create policy "owners read consents" on public.consents for select to authenticated
  using (shop_id in (select private.my_shops('owner')));
grant select on public.programs, public.consents to authenticated;
-- view_token and scan_code are left out on purpose.
grant select (id, shop_id, customer_id, program_id, stamps, created_at) on public.cards to authenticated;

-- Internal helpers -----------------------------------------------------------------------------------------

-- p_actor: a role instead of a person, for customers. Their account is deleted, so it is never stored either.
drop function private.log(uuid, text, jsonb);
create function private.log(p_shop_id uuid, p_action text, p_details jsonb default '{}', p_actor text default null) returns void
language sql security definer set search_path = '' as $$
  insert into public.audit_log (shop_id, actor_user_id, actor_name, action, details)
  select p_shop_id, case when p_actor is null then auth.uid() end,
    coalesce(p_actor, (select display_name from public.shop_members
              where shop_id = p_shop_id and user_id = auth.uid() and removed_at is null), 'Unknown'),
    p_action, p_details
$$;

create function private.current_program(p_shop_id uuid) returns public.programs
language sql stable security definer set search_path = '' as $$
  select * from public.programs where shop_id = p_shop_id order by version desc limit 1
$$;

create function private.record_code_request(p_shop_id uuid, p_contact text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.shops where id = p_shop_id for update; -- one at a time, so the limits hold
  delete from public.code_requests where created_at < now() - interval '1 day';
  if (select count(*) from public.code_requests where shop_id = p_shop_id and contact = p_contact) >= 5
     or (select count(*) from public.code_requests where shop_id = p_shop_id) >= 100 then
    raise exception 'code_limit' using errcode = 'P0001';
  end if;
  insert into public.code_requests (shop_id, contact) values (p_shop_id, p_contact);
end $$;

-- True when the caller is signed in with this number or email, which takes a code sent to it.
create function private.holds(p_channel text, p_contact text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users where id = auth.uid() and case p_channel
    when 'whatsapp' then phone_confirmed_at is not null and '+' || phone = p_contact
    when 'email' then email_confirmed_at is not null and lower(email) = p_contact
    else false end)
$$;

-- Accounts made only to check a code are marked by the app. Staff, owners and admins are never deleted here.
create function private.drop_code_account() returns void
language sql security definer set search_path = '' as $$
  delete from auth.users u where u.id = auth.uid() and u.raw_user_meta_data ->> 'purpose' = 'customer'
    and not exists (select 1 from public.shop_members where user_id = u.id)
    and not exists (select 1 from public.platform_admins where user_id = u.id)
$$;

-- Owner ----------------------------------------------------------------------------------------------------

create function public.save_program(p_shop_id uuid, p_stamps int, p_reward text, p_color text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.programs;
begin
  perform private.require_owner(p_shop_id);
  perform 1 from public.shops where id = p_shop_id for update;
  update public.shops set color = lower(p_color) where id = p_shop_id;
  v := private.current_program(p_shop_id);
  if v.id is null or (v.stamps_needed, v.reward::text) is distinct from (p_stamps, btrim(p_reward)) then
    insert into public.programs (shop_id, version, stamps_needed, reward)
      values (p_shop_id, coalesce(v.version, 0) + 1, p_stamps, btrim(p_reward));
  end if;
  perform private.log(p_shop_id, 'program.saved', jsonb_build_object('stamps', p_stamps, 'reward', btrim(p_reward)));
end $$;

-- Customer: joining ----------------------------------------------------------------------------------------

-- Everything the QR code makes public. No row until the owner has saved an offer.
create function public.join_page(p_code text) returns table (shop_name text, color text, stamps_needed int, reward text)
language sql stable security definer set search_path = '' as $$
  select s.name, s.color, p.stamps_needed, p.reward
  from public.shops s cross join lateral private.current_program(s.id) p
  where s.join_code = p_code and p.id is not null
$$;

-- Must run before a code is sent.
create function public.request_join(p_code text, p_contact text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_shop uuid := (select id from public.shops where join_code = p_code);
begin
  if v_shop is null or (private.current_program(v_shop)).id is null then
    raise exception 'not_available' using errcode = 'P0001';
  end if;
  if p_contact is null or char_length(p_contact) > 254 then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  perform private.record_code_request(v_shop, p_contact);
end $$;

-- p_wording is null when the box was left empty.
create function public.complete_join(p_code text, p_first_name text, p_phone text, p_email text,
  p_wording text, p_wording_version text) returns table (view_token text, is_new boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_shop uuid := (select id from public.shops where join_code = p_code);
  v_program public.programs := private.current_program(v_shop);
  v_channel text := case when p_email is null then 'whatsapp' else 'email' end;
  v_contact text := coalesce(lower(p_email), p_phone);
  v_customer uuid;
  v_new boolean := false;
begin
  if v_program.id is null then
    raise exception 'not_available' using errcode = 'P0001';
  end if;
  if not private.holds(v_channel, v_contact) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  perform 1 from public.shops where id = v_shop for update; -- a double submit waits here and finds the first card

  select id into v_customer from public.customers c where c.shop_id = v_shop
    and case v_channel when 'email' then c.email = v_contact else c.phone = v_contact and c.phone_confirmed end;
  if v_customer is null then
    v_new := true;
    insert into public.customers (shop_id, first_name, phone, email, channel, phone_confirmed)
      values (v_shop, btrim(p_first_name), p_phone, lower(p_email), v_channel, v_channel = 'whatsapp')
      returning id into v_customer;
    insert into public.cards (shop_id, customer_id, program_id) values (v_shop, v_customer, v_program.id);
    perform private.log(v_shop, 'customer.joined', jsonb_build_object('customer_id', v_customer), 'Customer');
  end if;
  if p_wording is not null then
    insert into public.consents (shop_id, customer_id, agreed, wording, wording_version, contact, method)
      values (v_shop, v_customer, true, p_wording, p_wording_version, v_contact, 'join form');
    update public.customers set reminders = true where id = v_customer;
  end if;
  perform private.drop_code_account();
  return query select c.view_token, v_new from public.cards c where c.shop_id = v_shop and c.customer_id = v_customer;
end $$;

-- Customer: the card ---------------------------------------------------------------------------------------
-- Holding the secret link is enough to see the card and to stop reminders. Deleting also needs a code.

create function public.card_page(p_token text) returns table (shop_name text, color text, join_code text, first_name text,
  stamps int, stamps_needed int, reward text, scan_code text, reminders boolean, channel text)
language sql stable security definer set search_path = '' as $$
  select s.name, s.color, s.join_code, u.first_name, c.stamps, p.stamps_needed, p.reward, c.scan_code, u.reminders, u.channel
  from public.cards c
  join public.shops s on s.id = c.shop_id
  join public.customers u on u.id = c.customer_id
  join public.programs p on p.id = c.program_id
  where c.view_token = p_token
$$;

create function public.set_reminders(p_token text, p_on boolean, p_wording text, p_wording_version text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.customers;
begin
  select u.* into v from public.cards c join public.customers u on u.id = c.customer_id
    where c.view_token = p_token for update of u;
  if v.id is null then
    raise exception 'not_available' using errcode = 'P0001';
  end if;
  if v.reminders is distinct from p_on then
    update public.customers set reminders = p_on where id = v.id;
    insert into public.consents (shop_id, customer_id, agreed, wording, wording_version, contact, method)
      values (v.shop_id, v.id, p_on, p_wording, p_wording_version, coalesce(v.email, v.phone), 'card page');
    perform private.log(v.shop_id, case when p_on then 'reminders.on' else 'reminders.off' end,
      jsonb_build_object('customer_id', v.id), 'Customer');
  end if;
end $$;

-- Returns where to send the code. The card holder already knows it.
create function public.request_delete(p_token text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v public.customers;
begin
  select u.* into v from public.cards c join public.customers u on u.id = c.customer_id where c.view_token = p_token;
  if v.id is null then
    raise exception 'not_available' using errcode = 'P0001';
  end if;
  perform private.record_code_request(v.shop_id, coalesce(v.email, v.phone));
  return coalesce(v.email, v.phone);
end $$;

create function public.delete_customer(p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.customers;
begin
  select u.* into v from public.cards c join public.customers u on u.id = c.customer_id
    where c.view_token = p_token for update of u;
  if v.id is null or not private.holds(v.channel, coalesce(v.email, v.phone)) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  delete from public.customers where id = v.id; -- cards and consents go with it
  delete from public.code_requests where shop_id = v.shop_id and contact = coalesce(v.email, v.phone);
  perform private.log(v.shop_id, 'customer.deleted', '{}', 'Customer');
  perform private.drop_code_account();
end $$;

grant execute on function public.save_program(uuid, int, text, text) to authenticated;
grant execute on function public.join_page(text), public.request_join(text, text), public.card_page(text),
  public.set_reminders(text, boolean, text, text), public.request_delete(text) to anon, authenticated;
grant execute on function public.complete_join(text, text, text, text, text, text), public.delete_customer(text)
  to authenticated;

-- Auth hook ------------------------------------------------------------------------------------------------

create or replace function private.before_user_created(event jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_phone text := '+' || ltrim(coalesce(event -> 'user' ->> 'phone', ''), '+');
begin
  if v_phone <> '+' and not exists (
    select 1 from public.shop_invites
    where phone = v_phone and accepted_at is null and cancelled_at is null and expires_at > now()
  ) and not exists (
    select 1 from public.code_requests where contact = v_phone and created_at > now() - interval '10 minutes'
  ) then
    return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'This number needs an invite.'));
  end if;
  return '{}'::jsonb;
end $$;
