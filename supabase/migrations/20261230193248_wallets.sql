-- Phase 4: cards saved in Apple Wallet and Google Wallet.

alter table public.cards add column changed_at timestamptz not null default now();

-- One row per place a card was saved. An iPhone registers itself; Google keeps one copy for all of a person's devices.
create table public.wallet_passes (
  card_id uuid not null,
  shop_id uuid not null,
  device text not null check (char_length(device) between 1 and 100), -- 'google', or the ID Apple gives the iPhone
  push_token text check (push_token ~ '^[0-9a-fA-F]{1,200}$'),
  primary key (card_id, device),
  foreign key (shop_id, card_id) references public.cards (shop_id, id) on delete cascade
);
create index wallet_passes_by_device on public.wallet_passes (device);
alter table public.wallet_passes enable row level security; -- no policy and no grant, functions only

create function private.card_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'cards' then
    new.changed_at := clock_timestamp();
    return new;
  end if;
  update public.cards set changed_at = clock_timestamp() where id = new.card_id;
  return null;
end $$;
create trigger card_changed before update on public.cards for each row execute function private.card_changed();
create trigger reward_changed after update on public.rewards for each row execute function private.card_changed();

create function private.wallet_view(p_card_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'shopId', s.id, 'shop', s.name, 'color', s.color, 'stamps', c.stamps,
    'needed', p.stamps_needed, 'reward', p.reward, 'changedAt', c.changed_at,
    'ready', array(select r.name::text from public.rewards r
      where r.card_id = c.id and r.redeemed_at is null and r.cancelled_at is null order by r.earned_at),
    'google', exists (select 1 from public.wallet_passes where card_id = c.id and device = 'google'),
    'iphones', array(select push_token from public.wallet_passes where card_id = c.id and push_token is not null))
  from public.cards c
  join public.shops s on s.id = c.shop_id
  join public.programs p on p.id = c.program_id
  where c.id = p_card_id
$$;

-- For whoever holds the card's secret link, which is also the password inside the Apple pass.
create function public.wallet_card(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.wallet_view(id) || jsonb_build_object('code', scan_code) from public.cards where view_token = p_token
$$;

-- For staff, right after they changed a visit: what to send to the wallets. Never the secret link or the code.
create function public.wallet_after_visit(p_visit_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v public.visits;
begin
  select * into v from public.visits where id = p_visit_id;
  perform private.require_member(v.shop_id);
  return private.wallet_view(v.card_id);
end $$;

create function public.saved_to_google(p_token text) returns void
language sql security definer set search_path = '' as $$
  insert into public.wallet_passes (card_id, shop_id, device)
    select id, shop_id, 'google' from public.cards where view_token = p_token
  on conflict do nothing
$$;

-- Apple's web service. Returns 'created', 'exists', or null when the token is not this card's.
create function public.apple_register(p_card_id uuid, p_token text, p_device text, p_push_token text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v public.cards;
begin
  select * into v from public.cards where id = p_card_id and view_token = p_token for update;
  if v.id is null or p_device = 'google' then
    return null;
  end if;
  update public.wallet_passes set push_token = p_push_token where card_id = v.id and device = p_device;
  if found then
    return 'exists';
  end if;
  if (select count(*) from public.wallet_passes where card_id = v.id) >= 10 then
    return null; -- nobody has this many phones
  end if;
  insert into public.wallet_passes (card_id, shop_id, device, push_token) values (v.id, v.shop_id, p_device, p_push_token);
  return 'created';
end $$;

create function public.apple_unregister(p_card_id uuid, p_token text, p_device text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.cards where id = p_card_id and view_token = p_token) then
    return false;
  end if;
  delete from public.wallet_passes where card_id = p_card_id and device = p_device and device <> 'google';
  return true;
end $$;

-- Apple sends no token here, only the phone's own ID. It gets card IDs and nothing else.
create function public.apple_changed(p_device text, p_since timestamptz) returns table (card_id uuid, changed_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.id, c.changed_at from public.wallet_passes w join public.cards c on c.id = w.card_id
  where w.device = p_device and p_device <> 'google' and (p_since is null or c.changed_at > p_since)
$$;

grant execute on function public.wallet_card(text), public.saved_to_google(text), public.apple_register(uuid, text, text, text),
  public.apple_unregister(uuid, text, text), public.apple_changed(text, timestamptz) to anon, authenticated;
grant execute on function public.wallet_after_visit(uuid) to authenticated;
