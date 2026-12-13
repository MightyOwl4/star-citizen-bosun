-- 00104 (056): the logbook — what the game itself reported about the
-- player, read by the desktop app with the player's consent and kept
-- for the player. A closed list of event kinds; the current location,
-- balance and ship as one row of state.
--
-- Writes come ONLY through logbook_append (no insert/update/delete
-- grant on either table): the function checks every event, makes a
-- resend a no-op, and moves the state forward, never backward.
-- History is kept 90 days (logbook_prune, run daily from the harbor
-- box as bosun_sync); state is not history and is never pruned.

create table logbook_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references users (id) on delete cascade,
  occurred_at timestamptz not null,
  kind text not null check (kind in (
    'location', 'balance',
    'ship_boarded', 'ship_left', 'ship_called', 'ship_stored',
    'item_moved', 'cargo_left',
    'purchase', 'sale', 'commodity_trade', 'refinery_order', 'transfer',
    'commodity_listing'
  )),
  payload jsonb not null default '{}'::jsonb
    check (jsonb_typeof(payload) = 'object' and pg_column_size(payload) <= 4096),
  -- the sender's own id for the event: a resend changes nothing
  event_key text not null check (char_length(event_key) between 8 and 80),
  received_at timestamptz not null default now(),
  unique (user_id, event_key)
);
create index logbook_events_by_user on logbook_events (user_id, occurred_at desc);
create index logbook_events_by_user_kind on logbook_events (user_id, kind, occurred_at desc);
create index logbook_events_by_age on logbook_events (occurred_at);

create table logbook_state (
  user_id uuid primary key references users (id) on delete cascade,
  -- the last major location arrived at, by the game's own code
  location_code text,
  location_at timestamptz,
  -- set when the player left it again; null = still there
  location_left_at timestamptz,
  balance bigint,
  balance_at timestamptz,
  -- the ship the player is aboard; owner only when it is not theirs
  ship_name text,
  ship_owner text,
  ship_at timestamptz,
  updated_at timestamptz not null default now()
);

-- The game's location codes are not in the wiki feed. Game data,
-- public, owner-curated; an unknown code is shown as the code itself.
create table game_place_codes (
  code text primary key,
  name text not null,
  location_slug text
);
insert into game_place_codes (code, name, location_slug) values
  ('RR_CRU_L1', 'CRU-L1 Ambitious Dream Station', null),
  ('RR_HUR_LEO', 'Everus Harbor', 'everus-harbor'),
  ('RR_P6_LEO', 'Ruin Station', 'ruin-station'),
  ('RR_JP_PyroStanton', 'Stanton Gateway (Pyro)', null),
  ('RR_JP_StantonPyro', 'Pyro Gateway (Stanton)', null),
  ('Stanton1_Lorville', 'Lorville', 'lorville');

alter table logbook_events enable row level security;
alter table logbook_state enable row level security;
alter table game_place_codes enable row level security;

create policy "own rows read" on logbook_events
  for select to authenticated
  using (user_id = (select auth.uid()));
create policy "own row read" on logbook_state
  for select to authenticated
  using (user_id = (select auth.uid()));
create policy "public read" on game_place_codes for select using (true);

grant select on logbook_events, logbook_state to authenticated;
grant select on game_place_codes to anon, authenticated;

-- Take a batch of events from the signed-in player's desktop app.
-- p_events: [{ "key": text, "kind": text, "at": timestamptz, "payload": {} }]
-- Returns how many were new.
create function logbook_append(p_events jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_new integer;
  c_batch constant integer := 500;
  c_ceiling constant integer := 200000;
begin
  if v_user is null then
    raise exception 'sign in to keep a logbook';
  end if;
  if p_events is null or jsonb_typeof(p_events) <> 'array' then
    raise exception 'logbook: events must be a list';
  end if;
  if jsonb_array_length(p_events) > c_batch then
    raise exception 'logbook: at most % events per call', c_batch;
  end if;
  if (select count(*) from logbook_events where user_id = v_user) + jsonb_array_length(p_events) > c_ceiling then
    raise exception 'Logbook is full: delete it in Settings to start over.';
  end if;

  -- every event is checked here; the table's own checks back it up
  if exists (
    select 1 from jsonb_array_elements(p_events) e
    where jsonb_typeof(e) <> 'object'
       or e ->> 'key' is null or e ->> 'kind' is null or e ->> 'at' is null
       or jsonb_typeof(coalesce(e -> 'payload', '{}'::jsonb)) <> 'object'
       or (e ->> 'at')::timestamptz > now() + interval '10 minutes'
       or (e ->> 'at')::timestamptz < now() - interval '90 days'
  ) then
    raise exception 'logbook: an event is malformed, in the future, or older than 90 days';
  end if;

  with incoming as (
    select e ->> 'key' as event_key, e ->> 'kind' as kind,
           (e ->> 'at')::timestamptz as occurred_at,
           coalesce(e -> 'payload', '{}'::jsonb) as payload
    from jsonb_array_elements(p_events) e
  ), ins as (
    insert into logbook_events (user_id, occurred_at, kind, payload, event_key)
    select v_user, occurred_at, kind, payload, event_key from incoming
    on conflict (user_id, event_key) do nothing
    returning 1
  )
  select count(*) into v_new from ins;

  insert into logbook_state (user_id) values (v_user) on conflict (user_id) do nothing;

  -- State moves FORWARD only: each part takes the newest event of its
  -- kind in this batch, and only if it is newer than what is held.
  update logbook_state s
  set location_code = x.code, location_at = x.at, location_left_at = null, updated_at = now()
  from (
    select e -> 'payload' ->> 'code' as code, (e ->> 'at')::timestamptz as at
    from jsonb_array_elements(p_events) e
    where e ->> 'kind' = 'location' and e -> 'payload' ->> 'phase' = 'arrived'
      and e -> 'payload' ->> 'code' is not null
    order by (e ->> 'at')::timestamptz desc limit 1
  ) x
  where s.user_id = v_user and (s.location_at is null or x.at > s.location_at);

  update logbook_state s
  set location_left_at = x.at, updated_at = now()
  from (
    select (e ->> 'at')::timestamptz as at
    from jsonb_array_elements(p_events) e
    where e ->> 'kind' = 'location' and e -> 'payload' ->> 'phase' = 'left'
    order by (e ->> 'at')::timestamptz desc limit 1
  ) x
  where s.user_id = v_user and s.location_at is not null and x.at > s.location_at
    and (s.location_left_at is null or x.at > s.location_left_at);

  update logbook_state s
  set balance = x.balance, balance_at = x.at, updated_at = now()
  from (
    select (e -> 'payload' ->> 'balance')::bigint as balance, (e ->> 'at')::timestamptz as at
    from jsonb_array_elements(p_events) e
    where e ->> 'kind' = 'balance' and e -> 'payload' ->> 'balance' ~ '^[0-9]{1,15}$'
    order by (e ->> 'at')::timestamptz desc limit 1
  ) x
  where s.user_id = v_user and (s.balance_at is null or x.at > s.balance_at);

  update logbook_state s
  set ship_name = case when x.kind = 'ship_boarded' then x.ship end,
      ship_owner = case when x.kind = 'ship_boarded' then x.owner end,
      ship_at = x.at, updated_at = now()
  from (
    select e ->> 'kind' as kind, e -> 'payload' ->> 'ship' as ship,
           e -> 'payload' ->> 'owner' as owner, (e ->> 'at')::timestamptz as at
    from jsonb_array_elements(p_events) e
    where e ->> 'kind' in ('ship_boarded', 'ship_left')
    order by (e ->> 'at')::timestamptz desc limit 1
  ) x
  where s.user_id = v_user and (s.ship_at is null or x.at > s.ship_at);

  return v_new;
end;
$$;

-- Delete the caller's whole logbook: history and state.
create function logbook_clear()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'sign in first';
  end if;
  delete from logbook_events where user_id = v_user;
  delete from logbook_state where user_id = v_user;
end;
$$;

-- Drop history older than 90 days, one batch per call; returns how
-- many went. Called in a loop by the harbor box until it answers 0.
-- No API role may run it — the grant lives in roles/bosun_sync.sql.
create function logbook_prune(p_batch integer default 5000)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_gone integer;
begin
  with doomed as (
    select id from logbook_events
    where occurred_at < now() - interval '90 days'
    order by occurred_at
    limit least(greatest(coalesce(p_batch, 5000), 1), 50000)
  ), del as (
    delete from logbook_events where id in (select id from doomed) returning 1
  )
  select count(*) into v_gone from del;
  return v_gone;
end;
$$;

-- hosted projects default-grant new functions to the API roles:
-- name them, `from public` alone leaves anon holding EXECUTE
revoke all on function logbook_append (jsonb) from public, anon, authenticated;
revoke all on function logbook_clear () from public, anon, authenticated;
revoke all on function logbook_prune (integer) from public, anon, authenticated;
grant execute on function logbook_append (jsonb) to authenticated;
grant execute on function logbook_clear () to authenticated;
