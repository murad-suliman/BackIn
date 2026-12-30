-- Phase 5: the owner sets up the shop step by step, then publishes.

alter table public.shops
  add column published_at timestamptz,
  add column logo_id uuid; -- a new ID with every upload, so a browser may keep a logo for ever
alter table public.programs add column valid_months smallint check (valid_months in (3, 6, 12));
alter table public.rewards add column valid_until date; -- the last day, in the shop's time zone

-- Shops that customers can already join stay open.
update public.shops s set published_at = now() where exists (select 1 from public.programs where shop_id = s.id);

-- Written and read by functions only.
create table public.shop_logos (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null unique references public.shops (id) on delete cascade,
  jpeg bytea not null check (octet_length(jpeg) <= 300000 and substr(jpeg, 1, 3) = '\xffd8ff')
);

create table public.reminder_settings (
  shop_id uuid primary key references public.shops (id) on delete cascade,
  first_on boolean not null,
  first_days smallint not null check (first_days >= 14),
  first_text smallint not null check (first_text between 0 and 2), -- which of the ready texts
  second_on boolean not null,
  second_days smallint not null check (second_days between first_days + 7 and 59),
  second_text smallint not null check (second_text between 0 and 2),
  offer private.label -- added to the card with the second message; null for none
);

-- Proof that the shop accepted the data processing agreement (GDPR, article 28).
create table public.agreements (
  id bigint generated always as identity primary key,
  shop_id uuid not null references public.shops (id) on delete cascade,
  version text not null check (char_length(version) between 1 and 40),
  accepted_by uuid not null,
  accepted_at timestamptz not null default now(),
  unique (shop_id, version)
);

alter table public.shop_logos enable row level security;
alter table public.reminder_settings enable row level security;
alter table public.agreements enable row level security;
create policy "owners read reminder settings" on public.reminder_settings for select to authenticated
  using (shop_id in (select private.my_shops('owner')));
create policy "owners read agreements" on public.agreements for select to authenticated
  using (shop_id in (select private.my_shops('owner')));
grant select on public.reminder_settings, public.agreements to authenticated;

-- Reward validity ------------------------------------------------------------------------------------------

create function private.usable(r public.rewards) returns boolean
language sql stable security definer set search_path = '' as $$
  select r.redeemed_at is null and r.cancelled_at is null
    and (r.valid_until is null or r.valid_until >= private.shop_day(r.shop_id, now()))
$$;

create function private.usable_rewards(p_card_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', r.name, 'until', r.valid_until) order by r.earned_at), '[]')
  from public.rewards r where r.card_id = p_card_id and private.usable(r)
$$;

-- One place for both rules, whichever function adds or uses a reward.
create function private.reward_validity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.valid_until := (private.shop_day(new.shop_id, now())
      + make_interval(months => (select valid_months from public.programs where id = new.program_id)))::date;
  elsif old.redeemed_at is null and new.redeemed_at is not null and not private.usable(old) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger reward_validity before insert or update of redeemed_at on public.rewards
  for each row execute function private.reward_validity();

create or replace function private.card_view(p_card_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id, 'name', split_part(u.full_name, ' ', 1), 'stamps', c.stamps, 'needed', p.stamps_needed, 'reward', p.reward,
    'stampedToday', private.stamped_on(c.id, private.shop_day(c.shop_id, now())),
    'checkBy', case u.channel when 'email' then 'email' else 'phone' end,
    'last', (select jsonb_build_object('on', visited_on, 'service', service_name) from public.visits
             where card_id = c.id and kind = 'paid' and reversed_at is null order by visited_at desc limit 1),
    'rewards', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by earned_at) from public.rewards r
             where card_id = c.id and private.usable(r)), '[]'))
  from public.cards c
  join public.customers u on u.id = c.customer_id
  join public.programs p on p.id = c.program_id
  where c.id = p_card_id
$$;

create or replace function private.wallet_view(p_card_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'shopId', s.id, 'shop', s.name, 'color', s.color, 'stamps', c.stamps,
    'needed', p.stamps_needed, 'reward', p.reward, 'changedAt', c.changed_at,
    'ready', private.usable_rewards(c.id), 'logo', s.logo_id,
    'google', exists (select 1 from public.wallet_passes where card_id = c.id and device = 'google'),
    'iphones', array(select push_token from public.wallet_passes where card_id = c.id and push_token is not null))
  from public.cards c
  join public.shops s on s.id = c.shop_id
  join public.programs p on p.id = c.program_id
  where c.id = p_card_id
$$;

-- Customer pages -------------------------------------------------------------------------------------------

-- Null until the shop is published.
create function private.live_shop(p_code text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.shops where join_code = p_code and published_at is not null
$$;

drop function public.join_page(text);
create function public.join_page(p_code text) returns table (shop_name text, color text, logo uuid, stamps_needed int,
  reward text, valid_months int)
language sql stable security definer set search_path = '' as $$
  select s.name, s.color, s.logo_id, p.stamps_needed, p.reward, p.valid_months
  from public.shops s cross join lateral private.current_program(s.id) p
  where s.id = private.live_shop(p_code)
$$;

create or replace function public.request_join(p_code text, p_contact text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_shop uuid := private.live_shop(p_code);
begin
  if v_shop is null then
    raise exception 'not_available' using errcode = 'P0001';
  end if;
  if p_contact is null or char_length(p_contact) > 254 then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  perform private.record_code_request(v_shop, p_contact);
end $$;

create or replace function public.complete_join(p_code text, p_name text, p_contact text, p_wording text, p_wording_version text,
  p_birthday date default null)
returns table (view_token text, is_new boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_shop uuid := private.live_shop(p_code);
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

drop function public.card_page(text);
create function public.card_page(p_token text) returns table (shop_name text, color text, logo uuid, join_code text,
  name text, stamps int, stamps_needed int, reward text, valid_months int, scan_code text, reminders boolean, channel text,
  birthday date, rewards jsonb)
language sql stable security definer set search_path = '' as $$
  select s.name, s.color, s.logo_id, s.join_code, u.full_name, c.stamps, p.stamps_needed, p.reward, p.valid_months,
    c.scan_code, u.reminders, u.channel, u.birthday, private.usable_rewards(c.id)
  from public.cards c
  join public.shops s on s.id = c.shop_id
  join public.customers u on u.id = c.customer_id
  join public.programs p on p.id = c.program_id
  where c.view_token = p_token
$$;

-- The picture as base64. Logos are public: they are on every join page.
create function public.shop_logo(p_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select encode(jpeg, 'base64') from public.shop_logos where id = p_id
$$;

-- Owner: setup ---------------------------------------------------------------------------------------------

drop function public.save_program(uuid, int, text, text);
create function public.save_program(p_shop_id uuid, p_stamps int, p_reward text, p_valid_months int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.programs;
begin
  perform private.require_owner(p_shop_id);
  perform 1 from public.shops where id = p_shop_id for update;
  v := private.current_program(p_shop_id);
  if v.id is null or (v.stamps_needed, v.reward::text, v.valid_months) is distinct from (p_stamps, btrim(p_reward), p_valid_months) then
    insert into public.programs (shop_id, version, stamps_needed, reward, valid_months)
      values (p_shop_id, coalesce(v.version, 0) + 1, p_stamps, btrim(p_reward), p_valid_months);
  end if;
  perform private.log(p_shop_id, 'program.saved',
    jsonb_build_object('stamps', p_stamps, 'reward', btrim(p_reward), 'valid_months', p_valid_months));
end $$;

-- p_logo: a JPEG as base64, an empty text to remove the logo, or null to keep it.
create function public.save_look(p_shop_id uuid, p_color text, p_logo text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_logo uuid;
begin
  perform private.require_owner(p_shop_id);
  update public.shops set color = lower(p_color) where id = p_shop_id;
  if p_logo is not null then
    delete from public.shop_logos where shop_id = p_shop_id;
    if p_logo <> '' then
      insert into public.shop_logos (shop_id, jpeg) values (p_shop_id, decode(p_logo, 'base64')) returning id into v_logo;
    end if;
    update public.shops set logo_id = v_logo where id = p_shop_id;
  end if;
  perform private.log(p_shop_id, 'look.saved');
end $$;

create function public.save_reminders(p_shop_id uuid, p_first_on boolean, p_first_days int, p_first_text int,
  p_second_on boolean, p_second_days int, p_second_text int, p_offer text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_owner(p_shop_id);
  insert into public.reminder_settings
    values (p_shop_id, p_first_on, p_first_days, p_first_text, p_second_on, p_second_days, p_second_text, btrim(p_offer))
  on conflict (shop_id) do update set first_on = excluded.first_on, first_days = excluded.first_days,
    first_text = excluded.first_text, second_on = excluded.second_on, second_days = excluded.second_days,
    second_text = excluded.second_text, offer = excluded.offer;
  perform private.log(p_shop_id, 'reminders.saved');
end $$;

create function public.publish_shop(p_shop_id uuid, p_agreement text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_owner(p_shop_id);
  perform 1 from public.shops where id = p_shop_id for update;
  if not exists (select 1 from public.services where shop_id = p_shop_id and archived_at is null)
     or (private.current_program(p_shop_id)).id is null
     or not exists (select 1 from public.reminder_settings where shop_id = p_shop_id) then
    raise exception 'not_ready' using errcode = 'P0001';
  end if;
  insert into public.agreements (shop_id, version, accepted_by) values (p_shop_id, p_agreement, auth.uid())
    on conflict (shop_id, version) do nothing;
  update public.shops set published_at = now() where id = p_shop_id and published_at is null;
  if found then
    perform private.log(p_shop_id, 'shop.published', jsonb_build_object('agreement', p_agreement));
  end if;
end $$;

grant execute on function public.join_page(text), public.card_page(text), public.shop_logo(uuid) to anon, authenticated;
grant execute on function public.save_program(uuid, int, text, int), public.save_look(uuid, text, text),
  public.save_reminders(uuid, boolean, int, int, boolean, int, int, text), public.publish_shop(uuid, text) to authenticated;
