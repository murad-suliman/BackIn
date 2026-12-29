-- Phase 1: shops, staff, invites, roles and tenant isolation.
--
-- How isolation works:
--   1. Every tenant row carries shop_id, and row level security filters reads by the caller's active membership.
--   2. No API role can write to a table. All writes go through the functions below, which check the role,
--      keep the business rules and add the log row in the same transaction.
--   3. Membership is looked up on every query, not stored in the token, so removed staff lose access at once.

create schema private;
revoke all on schema private from public;
grant usage on schema private to authenticated, supabase_auth_admin;

-- Default to closed: a table or function added later is unreachable until it is granted on purpose.
alter default privileges in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges in schema public revoke all on sequences from anon, authenticated, service_role;
alter default privileges in schema public revoke all on functions from anon, authenticated, service_role;
alter default privileges revoke execute on functions from public;

create domain private.e164 as text check (value ~ '^\+[1-9][0-9]{7,14}$');
create domain private.label as text check (char_length(btrim(value)) between 1 and 80);

-- Tables ---------------------------------------------------------------------------------------------------

create table public.shops (
  id uuid primary key default gen_random_uuid(),
  name private.label not null,
  address text not null check (char_length(btrim(address)) between 1 and 200),
  phone private.e164 not null,
  -- Settings per shop, so another country later is data and not a rewrite.
  country text not null default 'IE' check (country ~ '^[A-Z]{2}$'),
  currency text not null default 'EUR' check (currency ~ '^[A-Z]{3}$'),
  timezone text not null default 'Europe/Dublin',
  locale text not null default 'en',
  created_at timestamptz not null default now()
);

create table public.shop_members (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'barber')),
  display_name private.label not null,
  phone private.e164 not null,
  created_at timestamptz not null default now(),
  removed_at timestamptz
);
create unique index shop_members_one_active on public.shop_members (shop_id, user_id) where removed_at is null;
create unique index shop_members_one_owner on public.shop_members (shop_id) where role = 'owner' and removed_at is null;
-- V1 is one shop per owner. This also makes a double submit create one shop.
create unique index shop_members_one_shop_per_owner on public.shop_members (user_id) where role = 'owner' and removed_at is null;
create index shop_members_by_user on public.shop_members (user_id) where removed_at is null;

create table public.shop_invites (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  name private.label not null,
  phone private.e164 not null,
  token_hash bytea not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  accepted_by uuid references auth.users (id) on delete set null,
  cancelled_at timestamptz
);
create unique index shop_invites_one_pending on public.shop_invites (shop_id, phone)
  where accepted_at is null and cancelled_at is null;
create index shop_invites_by_phone on public.shop_invites (phone) where accepted_at is null and cancelled_at is null;

-- Minimal for now: it proves isolation on real customer data. Sign-up and consent arrive in phase 2.
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  first_name private.label not null,
  phone private.e164 not null,
  created_at timestamptz not null default now(),
  unique (shop_id, phone),
  unique (shop_id, id) -- lets later tables reference (shop_id, customer_id), so a row can never mix two shops
);

create table public.platform_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  shop_id uuid not null references public.shops (id) on delete cascade,
  actor_user_id uuid references auth.users (id) on delete set null,
  actor_name text not null,
  action text not null,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index audit_log_by_shop on public.audit_log (shop_id, created_at desc);

-- Row level security ---------------------------------------------------------------------------------------

create function private.my_shops(p_role text default null) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select shop_id from public.shop_members
  where user_id = (select auth.uid()) and removed_at is null and (p_role is null or role = p_role)
$$;

create function private.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins where user_id = (select auth.uid()))
$$;

grant execute on function private.my_shops(text), private.is_platform_admin() to authenticated;

alter table public.shops enable row level security;
alter table public.shop_members enable row level security;
alter table public.shop_invites enable row level security;
alter table public.customers enable row level security;
alter table public.platform_admins enable row level security;
alter table public.audit_log enable row level security;

create policy "members and the platform read shops" on public.shops for select to authenticated
  using (id in (select private.my_shops()) or (select private.is_platform_admin()));
create policy "owners read staff" on public.shop_members for select to authenticated
  using (shop_id in (select private.my_shops('owner')));
create policy "staff read their own membership" on public.shop_members for select to authenticated
  using (user_id = (select auth.uid()) and removed_at is null);
create policy "owners read invites" on public.shop_invites for select to authenticated
  using (shop_id in (select private.my_shops('owner')));
-- Barbers will look up one customer by full number through a function (phase 3), never list them.
create policy "owners read customers" on public.customers for select to authenticated
  using (shop_id in (select private.my_shops('owner')));
create policy "platform admins see themselves" on public.platform_admins for select to authenticated
  using (user_id = (select auth.uid()));
create policy "owners read the log" on public.audit_log for select to authenticated
  using (shop_id in (select private.my_shops('owner')));

revoke all on all tables in schema public from anon, authenticated, service_role;
grant select on public.shops, public.shop_members, public.customers, public.platform_admins, public.audit_log to authenticated;
-- token_hash is left out on purpose.
grant select (id, shop_id, name, phone, created_at, expires_at, accepted_at, accepted_by, cancelled_at)
  on public.shop_invites to authenticated;

-- Internal helpers -----------------------------------------------------------------------------------------

create function private.require_owner(p_shop_id uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_shop_id is null or p_shop_id not in (select private.my_shops('owner')) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
end $$;

-- Never put phone numbers or customer names in p_details: the log outlives the records it describes.
create function private.log(p_shop_id uuid, p_action text, p_details jsonb default '{}') returns void
language sql security definer set search_path = '' as $$
  insert into public.audit_log (shop_id, actor_user_id, actor_name, action, details)
  select p_shop_id, auth.uid(),
    coalesce((select display_name from public.shop_members
              where shop_id = p_shop_id and user_id = auth.uid() and removed_at is null), 'Unknown'),
    p_action, p_details
$$;

create function private.hash_token(p_token text) returns bytea
language sql immutable set search_path = '' as $$ select sha256(convert_to(p_token, 'UTF8')) $$;

-- Functions the app calls ----------------------------------------------------------------------------------

create function public.create_shop(p_name text, p_address text, p_phone text, p_owner_phone text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_shop uuid;
begin
  -- Owners use a confirmed email. Barbers have phone accounts and only join by invite.
  if not exists (select 1 from auth.users where id = auth.uid() and email_confirmed_at is not null) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  begin
    insert into public.shops (name, address, phone) values (btrim(p_name), btrim(p_address), p_phone) returning id into v_shop;
    insert into public.shop_members (shop_id, user_id, role, display_name, phone)
      values (v_shop, auth.uid(), 'owner', 'Owner', p_owner_phone);
  exception when unique_violation then
    -- Second submit of the same form: undo this insert and return the shop that exists.
    return (select shop_id from public.shop_members
            where user_id = auth.uid() and role = 'owner' and removed_at is null);
  end;
  perform private.log(v_shop, 'shop.created');
  return v_shop;
end $$;

create function public.update_shop(p_shop_id uuid, p_name text, p_address text, p_phone text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_owner(p_shop_id);
  update public.shops set name = btrim(p_name), address = btrim(p_address), phone = p_phone where id = p_shop_id;
  perform private.log(p_shop_id, 'shop.updated');
end $$;

-- Returns the secret for the invite link. Only its hash is stored, so it cannot be shown again.
create function public.create_invite(p_shop_id uuid, p_name text, p_phone text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_token text := gen_random_uuid()::text; -- 122 random bits
  v_invite uuid;
begin
  perform private.require_owner(p_shop_id);
  perform 1 from public.shops where id = p_shop_id for update; -- one at a time, so the limits hold
  if exists (select 1 from public.shop_members
             where shop_id = p_shop_id and phone = p_phone and role = 'barber' and removed_at is null) then
    raise exception 'already_member' using errcode = 'P0001';
  end if;
  -- An invite lets a number receive paid SMS codes, so both limits also cap what an abuser can cost us.
  if (select count(*) from public.shop_invites
      where shop_id = p_shop_id and created_at > now() - interval '1 day') >= 20 then
    raise exception 'invite_limit' using errcode = 'P0001';
  end if;
  update public.shop_invites set cancelled_at = now()
    where shop_id = p_shop_id and phone = p_phone and accepted_at is null and cancelled_at is null;
  if (select count(*) from public.shop_members where shop_id = p_shop_id and role = 'barber' and removed_at is null)
   + (select count(*) from public.shop_invites where shop_id = p_shop_id and accepted_at is null
        and cancelled_at is null and expires_at > now()) >= 10 then
    raise exception 'staff_limit' using errcode = 'P0001';
  end if;
  insert into public.shop_invites (shop_id, name, phone, token_hash)
    values (p_shop_id, btrim(p_name), p_phone, private.hash_token(v_token)) returning id into v_invite;
  perform private.log(p_shop_id, 'invite.created', jsonb_build_object('invite_id', v_invite));
  return v_token;
end $$;

create function public.cancel_invite(p_invite_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_shop uuid := (select shop_id from public.shop_invites where id = p_invite_id);
begin
  perform private.require_owner(v_shop);
  update public.shop_invites set cancelled_at = now()
    where id = p_invite_id and accepted_at is null and cancelled_at is null;
  if found then
    perform private.log(v_shop, 'invite.cancelled', jsonb_build_object('invite_id', p_invite_id));
  end if;
end $$;

-- What the barber sees before signing in. Only someone holding the secret link gets a row.
create function public.invite_preview(p_token text) returns table (shop_name text, name text, phone text)
language sql stable security definer set search_path = '' as $$
  select s.name, i.name, i.phone
  from public.shop_invites i join public.shops s on s.id = i.shop_id
  where i.token_hash = private.hash_token(p_token)
    and i.accepted_at is null and i.cancelled_at is null and i.expires_at > now()
$$;

create function public.accept_invite(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v public.shop_invites;
begin
  select * into v from public.shop_invites where token_hash = private.hash_token(p_token) for update;
  -- Repeated tap after success.
  if v.accepted_by = auth.uid() and v.shop_id in (select private.my_shops()) then
    return v.shop_id;
  end if;
  -- The link alone is not enough: the caller must have confirmed the invited number.
  if v.id is null or v.accepted_at is not null or v.cancelled_at is not null or v.expires_at <= now()
     or not exists (select 1 from auth.users where id = auth.uid()
                    and phone_confirmed_at is not null and '+' || phone = v.phone) then
    raise exception 'invite_invalid' using errcode = 'P0001';
  end if;
  update public.shop_invites set accepted_at = now(), accepted_by = auth.uid() where id = v.id;
  insert into public.shop_members (shop_id, user_id, role, display_name, phone)
    values (v.shop_id, auth.uid(), 'barber', v.name, v.phone);
  perform private.log(v.shop_id, 'invite.accepted', jsonb_build_object('invite_id', v.id));
  return v.shop_id;
end $$;

create function public.remove_member(p_member_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.shop_members;
begin
  select * into v from public.shop_members where id = p_member_id;
  perform private.require_owner(v.shop_id);
  if v.role = 'owner' then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  update public.shop_members set removed_at = now() where id = p_member_id and removed_at is null;
  if found then
    perform private.log(v.shop_id, 'member.removed', jsonb_build_object('member_id', p_member_id));
  end if;
end $$;

grant execute on function public.create_shop(text, text, text, text), public.update_shop(uuid, text, text, text),
  public.create_invite(uuid, text, text), public.cancel_invite(uuid), public.accept_invite(text),
  public.remove_member(uuid) to authenticated;
grant execute on function public.invite_preview(text) to anon, authenticated;

-- Auth hook ------------------------------------------------------------------------------------------------

-- Supabase Auth calls this before creating any account. Without it, anyone holding the public API key could
-- create phone accounts and make us pay for SMS to any number.
create function private.before_user_created(event jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_phone text := ltrim(coalesce(event -> 'user' ->> 'phone', ''), '+');
begin
  if v_phone <> '' and not exists (
    select 1 from public.shop_invites
    where phone = '+' || v_phone and accepted_at is null and cancelled_at is null and expires_at > now()
  ) then
    return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'This number needs an invite.'));
  end if;
  return '{}'::jsonb;
end $$;
grant execute on function private.before_user_created(jsonb) to supabase_auth_admin;
