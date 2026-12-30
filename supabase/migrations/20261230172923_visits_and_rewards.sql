-- Phase 3: services, visits, stamps, rewards and reversals.
--
-- Every change to a balance locks the card row first, so two phones cannot add or use the same thing twice.
-- Expected refusals are returned as a status, not raised, because a raise would also undo the count of wrong tries.

create extension if not exists pg_net;

alter table public.cards add unique (shop_id, id);

create table public.services (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  name private.label not null,
  price_cents int not null check (price_cents between 1 and 100000),
  position smallint not null,
  archived_at timestamptz
);
create unique index services_by_name on public.services (shop_id, lower(name));

create table public.owner_pins (
  shop_id uuid primary key references public.shops (id) on delete cascade,
  pin_hash text not null
);

create table public.visits (
  -- Chosen by the barber's phone, so sending the same visit again changes nothing.
  id uuid primary key,
  shop_id uuid not null references public.shops (id) on delete cascade,
  customer_id uuid, -- empty once the customer deletes their data
  card_id uuid,
  kind text not null check (kind in ('paid', 'reward')),
  -- Copied, so later changes to services do not rewrite history.
  service_name private.label not null,
  amount_cents int not null check (amount_cents between 0 and 100000 and (kind = 'reward') = (amount_cents = 0)),
  currency text not null,
  staff_name text not null,
  visited_at timestamptz not null,
  visited_on date not null, -- the day in the shop's time zone
  recorded_at timestamptz not null default now(),
  stamped boolean not null,
  -- Why the owner approved an extra stamp, or a reward without digits or a code.
  approval_reason text check (char_length(approval_reason) between 1 and 80),
  reward_id uuid,
  reversed_at timestamptz,
  reversed_by text,
  reverse_reason text check (char_length(reverse_reason) between 1 and 80),
  foreign key (shop_id, customer_id) references public.customers (shop_id, id) on delete set null (customer_id),
  foreign key (shop_id, card_id) references public.cards (shop_id, id) on delete set null (card_id)
);
create unique index visits_one_stamp_a_day on public.visits (card_id, visited_on)
  where stamped and approval_reason is null and reversed_at is null;
create index visits_by_shop on public.visits (shop_id, visited_at desc);
create index visits_by_card on public.visits (card_id, visited_at desc);

create table public.rewards (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null,
  card_id uuid not null,
  program_id uuid not null,
  name private.label not null,
  earned_at timestamptz not null default now(),
  redeemed_at timestamptz,
  redeemed_by text,
  cancelled_at timestamptz,
  foreign key (shop_id, card_id) references public.cards (shop_id, id) on delete cascade,
  foreign key (shop_id, program_id) references public.programs (shop_id, id)
);
create index rewards_by_card on public.rewards (card_id);
alter table public.visits add foreign key (reward_id) references public.rewards (id) on delete set null;

create table public.reward_codes (
  reward_id uuid primary key references public.rewards (id) on delete cascade,
  shop_id uuid not null references public.shops (id) on delete cascade,
  code text not null,
  expires_at timestamptz not null default now() + interval '10 minutes'
);

-- Wrong PINs, wrong digits and sent codes, counted over a day.
create table public.attempts (
  id bigint generated always as identity primary key,
  shop_id uuid not null references public.shops (id) on delete cascade,
  card_id uuid references public.cards (id) on delete cascade,
  kind text not null check (kind in ('pin', 'check', 'code')),
  created_at timestamptz not null default now()
);
create index attempts_by_shop on public.attempts (shop_id, kind, created_at);

alter table public.services enable row level security;
alter table public.visits enable row level security;
alter table public.rewards enable row level security;
alter table public.owner_pins enable row level security; -- these three: no policy and no grant, functions only
alter table public.reward_codes enable row level security;
alter table public.attempts enable row level security;

create policy "staff read services" on public.services for select to authenticated
  using (shop_id in (select private.my_shops()));
create policy "owners read visits" on public.visits for select to authenticated
  using (shop_id in (select private.my_shops('owner')));
create policy "owners read rewards" on public.rewards for select to authenticated
  using (shop_id in (select private.my_shops('owner')));
grant select on public.services, public.visits, public.rewards to authenticated;

-- Internal helpers -----------------------------------------------------------------------------------------

create function private.require_member(p_shop_id uuid) returns public.shop_members
language plpgsql stable security definer set search_path = '' as $$
declare
  v public.shop_members;
begin
  select * into v from public.shop_members where shop_id = p_shop_id and user_id = auth.uid() and removed_at is null;
  if v.id is null then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  return v;
end $$;

create function private.tries(p_shop_id uuid, p_card_id uuid, p_kind text) returns bigint
language sql stable security definer set search_path = '' as $$
  select count(*) from public.attempts
  where shop_id = p_shop_id and card_id is not distinct from p_card_id and kind = p_kind and created_at > now() - interval '1 day'
$$;

-- Null when the owner approves: they are signed in themselves, or their PIN is right.
create function private.owner_refusal(p_member public.shop_members, p_pin text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_hash text;
begin
  if p_member.role = 'owner' then
    return null;
  end if;
  select pin_hash into v_hash from public.owner_pins where shop_id = p_member.shop_id for update; -- one guess at a time
  if v_hash is null then
    return 'no_pin';
  end if;
  if private.tries(p_member.shop_id, null, 'pin') >= 5 then
    return 'pin_locked';
  end if;
  if extensions.crypt(coalesce(p_pin, ''), v_hash) = v_hash then
    return null;
  end if;
  insert into public.attempts (shop_id, kind) values (p_member.shop_id, 'pin');
  perform private.log(p_member.shop_id, 'pin.wrong');
  return 'wrong_pin';
end $$;

create function private.shop_day(p_shop_id uuid, p_at timestamptz) returns date
language sql stable security definer set search_path = '' as $$
  select (p_at at time zone timezone)::date from public.shops where id = p_shop_id
$$;

create function private.stamped_on(p_card_id uuid, p_day date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.visits
    where card_id = p_card_id and visited_on = p_day and stamped and reversed_at is null)
$$;

-- What a barber sees after a scan: enough to serve this customer, and no contact details.
create function private.card_view(p_card_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id, 'name', split_part(u.full_name, ' ', 1), 'stamps', c.stamps, 'needed', p.stamps_needed, 'reward', p.reward,
    'stampedToday', private.stamped_on(c.id, private.shop_day(c.shop_id, now())),
    'checkBy', case u.channel when 'email' then 'email' else 'phone' end,
    'last', (select jsonb_build_object('on', visited_on, 'service', service_name) from public.visits
             where card_id = c.id and kind = 'paid' and reversed_at is null order by visited_at desc limit 1),
    'rewards', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by earned_at) from public.rewards
             where card_id = c.id and redeemed_at is null and cancelled_at is null), '[]'))
  from public.cards c
  join public.customers u on u.id = c.customer_id
  join public.programs p on p.id = c.program_id
  where c.id = p_card_id
$$;

-- For the owner --------------------------------------------------------------------------------------------

-- p_services: [{"name": "Haircut", "price_cents": 2200}, …] in the order to show. Anything missing is archived.
create function public.save_services(p_shop_id uuid, p_services jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_owner(p_shop_id);
  if jsonb_array_length(p_services) not between 1 and 20 then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  perform 1 from public.shops where id = p_shop_id for update;
  update public.services set archived_at = now() where shop_id = p_shop_id and archived_at is null;
  insert into public.services (shop_id, name, price_cents, position)
    select p_shop_id, btrim(s ->> 'name'), (s ->> 'price_cents')::int, n
    from jsonb_array_elements(p_services) with ordinality as x (s, n)
  on conflict (shop_id, lower(name)) do update
    set name = excluded.name, price_cents = excluded.price_cents, position = excluded.position, archived_at = null;
  perform private.log(p_shop_id, 'services.saved');
end $$;

create function public.set_owner_pin(p_shop_id uuid, p_pin text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_owner(p_shop_id);
  if p_pin !~ '^[0-9]{4}$' then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  insert into public.owner_pins (shop_id, pin_hash) values (p_shop_id, extensions.crypt(p_pin, extensions.gen_salt('bf', 8)))
    on conflict (shop_id) do update set pin_hash = excluded.pin_hash;
  delete from public.attempts where shop_id = p_shop_id and kind = 'pin';
  perform private.log(p_shop_id, 'pin.changed');
end $$;

create function public.has_owner_pin(p_shop_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_shop_id in (select private.my_shops('owner')) and exists (select 1 from public.owner_pins where shop_id = p_shop_id)
$$;

-- Returns 'reversed', or 'reward_used' when nothing is left to take back and the owner has not said to go on.
create function public.reverse_visit(p_visit_id uuid, p_reason text, p_anyway boolean default false) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v public.visits;
  v_card public.cards;
  v_reward public.rewards;
begin
  select * into v from public.visits where id = p_visit_id;
  perform private.require_owner(v.shop_id);
  select * into v_card from public.cards where id = v.card_id for update;
  select * into v from public.visits where id = p_visit_id for update;
  if v.reversed_at is not null then
    return 'reversed';
  end if;
  if v.kind = 'reward' then
    update public.rewards set redeemed_at = null, redeemed_by = null where id = v.reward_id;
  elsif v.stamped and v_card.id is not null then
    if v_card.stamps > 0 then
      update public.cards set stamps = stamps - 1 where id = v_card.id;
    else
      select * into v_reward from public.rewards
        where card_id = v_card.id and redeemed_at is null and cancelled_at is null order by earned_at desc limit 1;
      if v_reward.id is not null then
        update public.rewards set cancelled_at = now() where id = v_reward.id;
        update public.cards set program_id = v_reward.program_id,
          stamps = (select stamps_needed - 1 from public.programs where id = v_reward.program_id)
          where id = v_card.id;
      elsif not p_anyway then
        return 'reward_used';
      end if;
    end if;
  end if;
  update public.visits set reversed_at = now(), reverse_reason = btrim(p_reason),
    reversed_by = (private.require_member(v.shop_id)).display_name where id = v.id;
  perform private.log(v.shop_id, 'visit.reversed', jsonb_build_object('visit_id', v.id, 'reason', btrim(p_reason)));
  return 'reversed';
end $$;

-- For anyone on the staff ----------------------------------------------------------------------------------

-- Null for a card of another shop too, so a scan never says that somebody is a customer elsewhere.
create function public.open_card(p_shop_id uuid, p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_member(p_shop_id);
  return (select private.card_view(id) from public.cards where shop_id = p_shop_id and scan_code = p_code);
end $$;

-- p_contact: the whole number like +353… or the whole email in lower case.
create function public.find_card(p_shop_id uuid, p_contact text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_card uuid;
begin
  perform private.require_member(p_shop_id);
  perform 1 from public.shop_members where shop_id = p_shop_id and user_id = auth.uid() and removed_at is null for update;
  if (select count(*) from public.audit_log where shop_id = p_shop_id and actor_user_id = auth.uid()
      and action = 'customer.searched' and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'search_limit' using errcode = 'P0001';
  end if;
  select c.id into v_card from public.cards c join public.customers u on u.id = c.customer_id
    where c.shop_id = p_shop_id and p_contact in (u.phone, u.email);
  perform private.log(p_shop_id, 'customer.searched', jsonb_build_object('found', v_card is not null));
  return private.card_view(v_card);
end $$;

-- p_visited_at is only sent for a visit that waited for the internet.
-- status: stamped, already_today, too_old, or why the owner's approval was refused.
create function public.record_visit(p_visit_id uuid, p_card_id uuid, p_service_id uuid, p_amount_cents int,
  p_visited_at timestamptz default null, p_reason text default null, p_pin text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_card public.cards;
  v_member public.shop_members;
  v_at timestamptz := least(coalesce(p_visited_at, now()), now());
  v_day date;
  v_extra boolean;
  v_refusal text;
  v_service text;
  v_needed int;
  v_reward public.programs;
begin
  select * into v_card from public.cards where id = p_card_id for update;
  v_member := private.require_member(v_card.shop_id);
  if exists (select 1 from public.visits where id = p_visit_id and card_id = v_card.id) then
    return jsonb_build_object('status', 'stamped', 'earned', (select r.name from public.rewards r join public.visits v
      on r.card_id = v.card_id and r.earned_at = v.recorded_at where v.id = p_visit_id), 'card', private.card_view(v_card.id));
  end if;
  if v_at < now() - interval '3 days' then
    return jsonb_build_object('status', 'too_old');
  end if;
  v_day := private.shop_day(v_card.shop_id, v_at);
  v_extra := private.stamped_on(v_card.id, v_day);
  if v_extra then
    if p_reason is null then
      return jsonb_build_object('status', 'already_today', 'card', private.card_view(v_card.id));
    end if;
    v_refusal := private.owner_refusal(v_member, p_pin);
    if v_refusal is not null then
      return jsonb_build_object('status', v_refusal);
    end if;
  end if;
  -- An archived service is fine: the barber's page may have loaded before it changed.
  select name into v_service from public.services where id = p_service_id and shop_id = v_card.shop_id;
  if v_service is null then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;

  insert into public.visits (id, shop_id, customer_id, card_id, kind, service_name, amount_cents, currency, staff_name,
      visited_at, visited_on, stamped, approval_reason)
    select p_visit_id, s.id, v_card.customer_id, v_card.id, 'paid', v_service, p_amount_cents, s.currency, v_member.display_name,
      v_at, v_day, true, case when v_extra then btrim(p_reason) end
    from public.shops s where s.id = v_card.shop_id;
  select * into v_reward from public.programs where id = v_card.program_id;
  if v_card.stamps + 1 >= v_reward.stamps_needed then
    -- The next round starts now, with the shop's current offer. The reward keeps the terms it was earned on.
    insert into public.rewards (shop_id, card_id, program_id, name)
      values (v_card.shop_id, v_card.id, v_reward.id, v_reward.reward);
    update public.cards set stamps = 0, program_id = (private.current_program(v_card.shop_id)).id where id = v_card.id;
  else
    v_reward := null;
    update public.cards set stamps = stamps + 1 where id = v_card.id;
  end if;
  perform private.log(v_card.shop_id, case when v_extra then 'visit.extra_stamp' else 'visit.recorded' end,
    jsonb_strip_nulls(jsonb_build_object('visit_id', p_visit_id, 'reason', case when v_extra then btrim(p_reason) end)));
  return jsonb_build_object('status', 'stamped', 'earned', v_reward.reward, 'card', private.card_view(v_card.id));
end $$;

-- Sends the customer a 4-digit code. The database sends it, so no member of staff can read it on the way.
-- The words are here and not in the app for the same reason: staff must not be able to change what the email says.
create function public.send_reward_code(p_reward_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_card public.cards;
  v_email text;
  v_shop text;
  v_code text := lpad((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint % 10000)::text, 4, '0');
  v_key text := (select decrypted_secret from vault.decrypted_secrets where name = 'resend_api_key');
begin
  select c.* into v_card from public.cards c where c.id = (select card_id from public.rewards where id = p_reward_id) for update;
  perform private.require_member(v_card.shop_id);
  select u.email, s.name into v_email, v_shop from public.customers u join public.shops s on s.id = u.shop_id
    where u.id = v_card.customer_id;
  if v_email is null
     or not exists (select 1 from public.rewards where id = p_reward_id and redeemed_at is null and cancelled_at is null) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if v_key is null then
    return jsonb_build_object('status', 'email_off');
  end if;
  if private.tries(v_card.shop_id, v_card.id, 'code') >= 5 then
    return jsonb_build_object('status', 'code_limit');
  end if;
  insert into public.attempts (shop_id, card_id, kind) values (v_card.shop_id, v_card.id, 'code');
  insert into public.reward_codes (reward_id, shop_id, code) values (p_reward_id, v_card.shop_id, v_code)
    on conflict (reward_id) do update set code = excluded.code, expires_at = excluded.expires_at;
  perform net.http_post(
    -- email_api_url is only set in tests.
    url := coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'email_api_url'), 'https://api.resend.com/emails'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
    body := jsonb_build_object('from', 'BackIn <codes@mail.backin.ie>', 'to', jsonb_build_array(v_email),
      'subject', 'Your reward code for ' || v_shop,
      'text', 'Your code is ' || v_code || '. Tell it to your barber at ' || v_shop
        || ' to use your reward. It works for 10 minutes. If you are not at the shop, ignore this email.'));
  return jsonb_build_object('status', 'sent', 'to', left(v_email, 1) || '•••' || substr(v_email, strpos(v_email, '@')));
end $$;

-- p_check: the last 3 digits of the number, or the code from the email. With p_reason, the owner approves instead.
-- status: used, already_used, wrong_check, check_locked, or why the owner's approval was refused.
create function public.redeem_reward(p_visit_id uuid, p_reward_id uuid, p_check text default null,
  p_reason text default null, p_pin text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_card public.cards;
  v_member public.shop_members;
  v_reward public.rewards;
  v_customer public.customers;
  v_refusal text;
begin
  select c.* into v_card from public.cards c where c.id = (select card_id from public.rewards where id = p_reward_id) for update;
  v_member := private.require_member(v_card.shop_id);
  select * into v_reward from public.rewards where id = p_reward_id;
  if exists (select 1 from public.visits where id = p_visit_id and reward_id = p_reward_id and reversed_at is null) then
    return jsonb_build_object('status', 'used', 'card', private.card_view(v_card.id));
  end if;
  if v_reward.redeemed_at is not null then
    return jsonb_build_object('status', 'already_used', 'at', v_reward.redeemed_at, 'by', v_reward.redeemed_by);
  end if;
  if v_reward.cancelled_at is not null then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;

  if p_reason is not null then
    v_refusal := private.owner_refusal(v_member, p_pin);
    if v_refusal is not null then
      return jsonb_build_object('status', v_refusal);
    end if;
  else
    if private.tries(v_card.shop_id, v_card.id, 'check') >= 5 then
      return jsonb_build_object('status', 'check_locked');
    end if;
    select * into v_customer from public.customers where id = v_card.customer_id;
    if not coalesce(case when v_customer.channel = 'email'
        then exists (select 1 from public.reward_codes where reward_id = p_reward_id and code = p_check and expires_at > now())
        else right(v_customer.phone, 3) = p_check end, false) then
      insert into public.attempts (shop_id, card_id, kind) values (v_card.shop_id, v_card.id, 'check');
      return jsonb_build_object('status', 'wrong_check');
    end if;
  end if;

  update public.rewards set redeemed_at = now(), redeemed_by = v_member.display_name where id = p_reward_id;
  delete from public.reward_codes where reward_id = p_reward_id;
  insert into public.visits (id, shop_id, customer_id, card_id, kind, service_name, amount_cents, currency, staff_name,
      visited_at, visited_on, stamped, approval_reason, reward_id)
    select p_visit_id, s.id, v_card.customer_id, v_card.id, 'reward', v_reward.name, 0, s.currency, v_member.display_name,
      now(), private.shop_day(s.id, now()), false, btrim(p_reason), p_reward_id
    from public.shops s where s.id = v_card.shop_id;
  perform private.log(v_card.shop_id, case when p_reason is null then 'reward.used' else 'reward.used_by_owner' end,
    jsonb_strip_nulls(jsonb_build_object('visit_id', p_visit_id, 'reason', btrim(p_reason))));
  return jsonb_build_object('status', 'used', 'card', private.card_view(v_card.id));
end $$;

-- For the customer -----------------------------------------------------------------------------------------

drop function public.card_page(text);
create function public.card_page(p_token text) returns table (shop_name text, color text, join_code text, name text,
  stamps int, stamps_needed int, reward text, scan_code text, reminders boolean, channel text,
  birthday date, rewards text[])
language sql stable security definer set search_path = '' as $$
  select s.name, s.color, s.join_code, u.full_name, c.stamps, p.stamps_needed, p.reward, c.scan_code, u.reminders, u.channel,
    u.birthday, array(select r.name::text from public.rewards r
      where r.card_id = c.id and r.redeemed_at is null and r.cancelled_at is null order by r.earned_at)
  from public.cards c
  join public.shops s on s.id = c.shop_id
  join public.customers u on u.id = c.customer_id
  join public.programs p on p.id = c.program_id
  where c.view_token = p_token
$$;

create function public.card_visits(p_token text) returns table (id uuid, visited_on date, service text, free boolean)
language sql stable security definer set search_path = '' as $$
  select v.id, v.visited_on, v.service_name, v.kind = 'reward'
  from public.visits v join public.cards c on c.id = v.card_id
  where c.view_token = p_token and v.reversed_at is null order by v.visited_at desc limit 20
$$;

grant execute on function public.card_page(text), public.card_visits(text) to anon, authenticated;
grant execute on function public.save_services(uuid, jsonb), public.set_owner_pin(uuid, text), public.has_owner_pin(uuid),
  public.reverse_visit(uuid, text, boolean), public.open_card(uuid, text), public.find_card(uuid, text),
  public.record_visit(uuid, uuid, uuid, int, timestamptz, text, text), public.send_reward_code(uuid),
  public.redeem_reward(uuid, uuid, text, text, text) to authenticated;
