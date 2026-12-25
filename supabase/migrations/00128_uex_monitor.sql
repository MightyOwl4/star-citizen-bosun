-- 072 UEX monitor: watches over UEX's newest listings.
--
-- The harbor box reads UEX's feed (the newest listings, site-wide)
-- once a minute for everybody and stores what it had not seen. A
-- player's WATCH is a saved filter; the matcher below, run by the box
-- after each read, checks the watches that are due against the rows
-- that arrived since their last check and writes HITS — the owner's
-- rows, the only thing a client reads.
--
-- The box never reads a watch and never writes a hit: it inserts feed
-- rows and calls run_uex_watches(). Clients never read the feed: a hit
-- carries a copy of what it shows.
--
-- What holds the database's work down (the API's cost is flat, this
-- one is not): watches per account by TIER, the pace by tier, a watch
-- lapsing after 7 days unless renewed, hits kept 48 hours and 200 a
-- watch, the feed kept 48 hours.

-- ---- the feed ------------------------------------------------------
-- `seq` is the cursor everything uses — OURS, not UEX's id or date:
-- UEX approves a listing minutes to hours after its date, so one can
-- enter the feed below its top. New = a listing_id not held here.
create table uex_feed_listings (
  seq bigint generated always as identity primary key,
  listing_id bigint not null unique,
  slug text not null,
  title text not null,
  operation text not null check (operation in ('sell', 'buy')),
  uex_item_id integer,
  id_category integer,
  id_star_system integer,
  unit text,
  price numeric,
  currency text,
  quality smallint,
  location text,
  -- the seller's UEX name is NOT kept: nothing matches on it, and the
  -- listing's own page on UEX shows it (COMMITMENT §3.5)
  listed_at timestamptz,
  seen_at timestamptz not null default now()
);
create index uex_feed_listings_by_seen on uex_feed_listings (seen_at);
-- closed to the API roles: no policy, no grant
alter table uex_feed_listings enable row level security;

-- one row: when the feed was last read, and whether UEX answered
create table uex_feed_state (
  id boolean primary key default true check (id),
  read_at timestamptz,
  ok boolean not null default true,
  new_rows integer not null default 0,
  note text
);
insert into uex_feed_state (id) values (true);
alter table uex_feed_state enable row level security;
create policy "signed-in read" on uex_feed_state
  for select to authenticated using (true);
grant select on uex_feed_state to authenticated;

-- ---- tiers ---------------------------------------------------------
-- A flag, set once: when an account first meets a tier's condition the
-- tier is written here and stays. Never lowered, never worked out
-- again once it is 3. No row = tier 1.
create table user_tiers (
  user_id uuid primary key references users (id) on delete cascade,
  tier smallint not null check (tier between 1 and 3),
  reached_at timestamptz not null default now()
);
alter table user_tiers enable row level security;
create policy "own row read" on user_tiers
  for select to authenticated using (user_id = (select auth.uid()));
grant select on user_tiers to authenticated;

-- What an account's use amounts to, over the last four 7-day weeks:
--   active_weeks   weeks with a change to its holdings or a logbook
--                  event received
--   desktop_weeks  weeks with at least 2 days on which the desktop app
--                  sent something: a logbook event (by the day it was
--                  RECEIVED — an imported old log is one day, not
--                  many) or a box scan
-- and raises the flag when a higher tier is met:
--   2  the account is 28 days old, holds something, 2 active weeks
--   3  4 desktop weeks
create function tier_claim(p_user uuid)
returns table (tier smallint, account_days integer, holds boolean, active_weeks integer, desktop_weeks integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_have smallint;
  v_days integer;
  v_holds boolean;
  v_active integer;
  v_desktop integer;
  v_tier smallint := 1;
begin
  select t.tier into v_have from user_tiers t where t.user_id = p_user;
  v_have := coalesce(v_have, 1);

  select floor(extract(epoch from now() - u.created_at) / 86400)::integer
    into v_days from users u where u.id = p_user;
  v_days := coalesce(v_days, 0);

  v_holds := exists (select 1 from holdings h where h.user_id = p_user)
    or exists (select 1 from fleet f where f.user_id = p_user)
    or exists (select 1 from wishlist_entries w where w.user_id = p_user);

  with days as (
    select (floor(extract(epoch from now() - c.changed_at) / 604800))::integer as wk,
           c.changed_at::date as d, c.channel = 'scan' as desktop
    from holding_changes c
    where c.user_id = p_user and c.changed_at > now() - interval '28 days'
    union all
    select (floor(extract(epoch from now() - e.received_at) / 604800))::integer,
           e.received_at::date, true
    from logbook_events e
    where e.user_id = p_user and e.received_at > now() - interval '28 days'
  ), weeks as (
    select wk, count(distinct d) filter (where desktop) as desktop_days
    from days where wk between 0 and 3 group by wk
  )
  select count(*)::integer, (count(*) filter (where desktop_days >= 2))::integer
    into v_active, v_desktop from weeks;

  if v_desktop >= 4 then
    v_tier := 3;
  elsif v_days >= 28 and v_holds and v_active >= 2 then
    v_tier := 2;
  end if;

  if v_tier > v_have then
    insert into user_tiers (user_id, tier) values (p_user, v_tier)
    on conflict (user_id) do update set tier = excluded.tier, reached_at = now()
      where user_tiers.tier < excluded.tier;
    v_have := v_tier;
  end if;

  return query select v_have, v_days, v_holds, v_active, v_desktop;
end;
$$;
revoke all on function tier_claim (uuid) from public, anon, authenticated;

-- The caller's tier, raised if they have earned a higher one, with the
-- numbers behind it so the app can say what the next tier takes.
create function claim_tier()
returns table (tier smallint, account_days integer, holds boolean, active_weeks integer, desktop_weeks integer)
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'sign in first';
  end if;
  return query select * from tier_claim(auth.uid());
end;
$$;
revoke all on function claim_tier () from public, anon, authenticated;
grant execute on function claim_tier () to authenticated;

-- ---- watches -------------------------------------------------------
create table uex_watches (
  id bigint generated always as identity primary key,
  user_id uuid not null references users (id) on delete cascade,
  name text check (name is null or char_length(name) between 1 and 40),
  -- what: a UEX item, or words every one of which is in the title
  uex_item_id integer,
  item_uuid uuid,
  words text check (words is null or char_length(words) between 1 and 60),
  operation text not null default 'sell' check (operation in ('sell', 'buy')),
  quality_min smallint check (quality_min between 0 and 1000),
  quality_max smallint check (quality_max between 0 and 1000),
  -- in the listing's own unit and currency, as UEX shows it
  price_max numeric check (price_max > 0),
  id_star_system integer,
  -- minutes between two checks; 1 = immediate, tier 3 only
  pace_min smallint not null default 30 check (pace_min in (1, 15, 30, 60)),
  expires_at timestamptz not null default now() + interval '7 days',
  created_at timestamptz not null default now(),
  -- something must narrow it: an item, or at least three letters
  constraint uex_watches_narrow check (
    uex_item_id is not null or char_length(btrim(coalesce(words, ''))) >= 3),
  constraint uex_watches_quality_order check (
    quality_min is null or quality_max is null or quality_min <= quality_max)
);
create index uex_watches_by_user on uex_watches (user_id);
create index uex_watches_live on uex_watches (expires_at);

alter table uex_watches enable row level security;
create policy "own rows" on uex_watches
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
grant select, insert, update, delete on uex_watches to authenticated;

-- where a watch stands in the feed: the matcher's, read-only to its owner
create table uex_watch_state (
  watch_id bigint primary key references uex_watches (id) on delete cascade,
  cursor_seq bigint not null default 0,
  checked_at timestamptz
);
alter table uex_watch_state enable row level security;
create policy "own watch read" on uex_watch_state
  for select to authenticated
  using (exists (select 1 from uex_watches w
                 where w.id = watch_id and w.user_id = (select auth.uid())));
grant select on uex_watch_state to authenticated;

create table uex_watch_hits (
  id bigint generated always as identity primary key,
  watch_id bigint not null references uex_watches (id) on delete cascade,
  user_id uuid not null references users (id) on delete cascade,
  listing_id bigint not null,
  -- the copy a hit shows; the feed row itself is gone in 48 hours
  slug text not null,
  title text not null,
  operation text not null,
  quality smallint,
  price numeric,
  unit text,
  currency text,
  location text,
  listed_at timestamptz,
  found_at timestamptz not null default now(),
  seen_at timestamptz,
  unique (watch_id, listing_id)
);
create index uex_watch_hits_by_user on uex_watch_hits (user_id, found_at desc);

alter table uex_watch_hits enable row level security;
create policy "own rows read" on uex_watch_hits
  for select to authenticated using (user_id = (select auth.uid()));
create policy "own rows seen" on uex_watch_hits
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
grant select on uex_watch_hits to authenticated;
-- a client marks a hit seen and nothing else
grant update (seen_at) on uex_watch_hits to authenticated;

-- ---- the rules a watch is saved under ------------------------------
-- Caps as a BEFORE row trigger, not a policy subquery (the 038 rule).
-- SECURITY DEFINER: it reads the tier flag and may raise it.
create function uex_watches_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tier smallint;
  v_cap integer;
  v_count integer;
begin
  select t.tier into v_tier from tier_claim(new.user_id) t;
  v_cap := case v_tier when 3 then 20 when 2 then 10 else 3 end;

  if tg_op = 'INSERT' then
    select count(*) into v_count from uex_watches w where w.user_id = new.user_id;
    if v_count >= v_cap then
      raise exception 'watch limit reached: % watches at tier %', v_cap, v_tier
        using errcode = 'check_violation';
    end if;
    new.expires_at := now() + interval '7 days';
    new.created_at := now();
  else
    new.user_id := old.user_id;
    new.created_at := old.created_at;
    -- Renew is a plain update; it cannot reach past 7 days from now
    new.expires_at := least(new.expires_at, now() + interval '7 days');
  end if;

  if new.pace_min = 1 and v_tier < 3 then
    raise exception 'the immediate pace needs tier 3'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function uex_watches_rules () from public, anon, authenticated;

create trigger uex_watches_rules
  before insert or update on uex_watches
  for each row execute function uex_watches_rules ();

-- ---- matching ------------------------------------------------------
-- Hits for the given watches. p_lookback false: feed rows past each
-- watch's cursor (a check). p_lookback true: everything still kept,
-- written as already seen (what answers a watch the moment it is
-- saved — shown, never announced).
create function uex_watch_collect(p_ids bigint[], p_lookback boolean)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_n integer;
begin
  insert into uex_watch_hits
    (watch_id, user_id, listing_id, slug, title, operation, quality, price,
     unit, currency, location, listed_at, seen_at)
  select w.id, w.user_id, f.listing_id, f.slug, f.title, f.operation, f.quality, f.price,
         f.unit, f.currency, f.location, f.listed_at,
         case when p_lookback then now() end
  from uex_watches w
  join uex_watch_state s on s.watch_id = w.id
  join uex_feed_listings f
    on f.operation = w.operation
   and (p_lookback or f.seq > s.cursor_seq)
   and (w.uex_item_id is null or f.uex_item_id = w.uex_item_id)
   -- a listing without a quality never answers a quality bound
   and (w.quality_min is null or f.quality >= w.quality_min)
   and (w.quality_max is null or f.quality <= w.quality_max)
   and (w.price_max is null or f.price <= w.price_max)
   and (w.id_star_system is null or f.id_star_system = w.id_star_system)
   -- every word in the title, case-blind; plain text, never a pattern
   and not exists (
     select 1
     from unnest(string_to_array(lower(btrim(coalesce(w.words, ''))), ' ')) as t (word)
     where t.word <> '' and position(t.word in lower(f.title)) = 0)
  where w.id = any (p_ids)
  on conflict (watch_id, listing_id) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function uex_watch_collect (bigint[], boolean) from public, anon, authenticated;

-- a new watch starts at the feed's top and shows what already answers it
create function uex_watches_start()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into uex_watch_state (watch_id, cursor_seq, checked_at)
  values (new.id, coalesce((select max(seq) from uex_feed_listings), 0), now());
  perform uex_watch_collect(array[new.id], true);
  return null;
end;
$$;
revoke all on function uex_watches_start () from public, anon, authenticated;

create trigger uex_watches_start
  after insert on uex_watches
  for each row execute function uex_watches_start ();

-- One pass, called by the harbor box after each read of the feed:
-- the watches that are due are checked against what arrived since
-- their last check, then the old rows are trimmed. Returns the hits
-- written. No API role may run it — the grant is the box's
-- (supabase/roles/bosun_sync.sql).
create function run_uex_watches()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_top bigint;
  v_due bigint[];
  v_hits integer := 0;
begin
  select coalesce(max(seq), 0) into v_top from uex_feed_listings;

  -- 20 s of slack: the box ticks by the minute, give or take
  select coalesce(array_agg(w.id), '{}') into v_due
  from uex_watches w
  join uex_watch_state s on s.watch_id = w.id
  where w.expires_at > now()
    and (s.checked_at is null
         or s.checked_at + make_interval(mins => w.pace_min) <= now() + interval '20 seconds');

  if cardinality(v_due) > 0 then
    v_hits := uex_watch_collect(v_due, false);
    update uex_watch_state set cursor_seq = v_top, checked_at = now()
    where watch_id = any (v_due);

    -- at most 200 hits a watch, oldest first to go
    delete from uex_watch_hits h
    using (
      select id, row_number() over (partition by watch_id order by found_at desc, id desc) as rn
      from uex_watch_hits where watch_id = any (v_due)
    ) r
    where h.id = r.id and r.rn > 200;
  end if;

  delete from uex_watch_hits where found_at < now() - interval '48 hours';
  delete from uex_feed_listings where seen_at < now() - interval '48 hours';
  return v_hits;
end;
$$;
revoke all on function run_uex_watches () from public, anon, authenticated;

-- ---- the box's write set (mirrors supabase/roles/bosun_sync.sql) ---
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'bosun_sync') then
    grant select, insert on table uex_feed_listings to bosun_sync;
    grant select, update on table uex_feed_state to bosun_sync;
    grant usage, select on sequence uex_feed_listings_seq_seq to bosun_sync;
    grant execute on function run_uex_watches () to bosun_sync;
  end if;
end $$;

-- ---- the player's file (00121) gains the watches -------------------
create or replace function export_my_data()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
  spec record;
  rows jsonb;
  tables jsonb := '{}'::jsonb;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;

  for spec in
    select * from (values
      -- the account itself
      ('users',                     'id = $1',                                   array[]::text[]),
      ('user_settings',             'user_id = $1',                              array[]::text[]),
      -- materials and what is stored
      ('holdings',                  'user_id = $1',                              array[]::text[]),
      ('holding_boxes',             'holding_id in (select id from holdings where user_id = $1)', array[]::text[]),
      ('holding_compositions',      'holding_id in (select id from holdings where user_id = $1)', array[]::text[]),
      ('holding_slot_qualities',    'holding_id in (select id from holdings where user_id = $1)', array[]::text[]),
      ('holding_changes',           'user_id = $1',                              array[]::text[]),
      ('stash_sets',                'user_id = $1',                              array[]::text[]),
      ('stash_set_pieces',          'user_id = $1',                              array[]::text[]),
      ('locker_kits',               'user_id = $1',                              array[]::text[]),
      ('locker_slots',              'kit_id in (select id from locker_kits where user_id = $1)', array[]::text[]),
      -- refining, crafting, the wishlist
      ('refinery_orders',           'user_id = $1',                              array[]::text[]),
      ('refinery_order_yields',     'order_id in (select id from refinery_orders where user_id = $1)', array[]::text[]),
      ('blueprint_flags',           'user_id = $1',                              array[]::text[]),
      ('craft_presets',             'user_id = $1',                              array[]::text[]),
      ('craft_preset_values',       'preset_id in (select id from craft_presets where user_id = $1)', array[]::text[]),
      ('craft_log',                 'user_id = $1',                              array[]::text[]),
      ('wishlist_entries',          'user_id = $1',                              array[]::text[]),
      ('wishlist_material_offsets', 'entry_id in (select id from wishlist_entries where user_id = $1)', array[]::text[]),
      -- ships
      ('fleet',                     'user_id = $1',                              array[]::text[]),
      ('fleet_loadout',             'ship_id in (select id from fleet where user_id = $1)', array[]::text[]),
      ('fleet_share',               'user_id = $1',                              array[]::text[]),
      -- moving and trading
      ('transits',                  'user_id = $1',                              array[]::text[]),
      ('transit_cargo',             'transit_id in (select id from transits where user_id = $1)', array[]::text[]),
      ('transit_cargo_boxes',       'cargo_id in (select c.id from transit_cargo c join transits t on t.id = c.transit_id where t.user_id = $1)', array[]::text[]),
      ('trades',                    'user_id = $1',                              array[]::text[]),
      ('trade_lines',               'trade_id in (select id from trades where user_id = $1)', array[]::text[]),
      ('trade_line_boxes',          'line_id in (select l.id from trade_lines l join trades t on t.id = l.trade_id where t.user_id = $1)', array[]::text[]),
      -- lenses, share links, organisations
      ('lenses',                    'user_id = $1',                              array[]::text[]),
      ('lens_rules',                'lens_id in (select id from lenses where user_id = $1)', array[]::text[]),
      ('lens_shares',               'user_id = $1',                              array[]::text[]),
      ('org_members',               'user_id = $1',                              array[]::text[]),
      ('org_contributions',         'user_id = $1',                              array[]::text[]),
      ('org_pledges',               'user_id = $1',                              array[]::text[]),
      -- the logbook
      ('logbook_events',            'user_id = $1',                              array[]::text[]),
      ('logbook_state',             'user_id = $1',                              array[]::text[]),
      ('logbook_place_sightings',   'user_id = $1',                              array[]::text[]),
      ('pending_dismissals',        'user_id = $1',                              array[]::text[]),
      -- connections to other services, without their keys
      ('integrations',              'user_id = $1',                              array['sink_token']),
      ('integration_events',        'user_id = $1',                              array[]::text[]),
      ('uex_accounts',              'user_id = $1',                              array['secret_key_enc']),
      ('uex_feeds',                 'user_id = $1',                              array[]::text[]),
      -- the UEX monitor (072)
      ('uex_watches',               'user_id = $1',                              array[]::text[]),
      ('uex_watch_state',           'watch_id in (select id from uex_watches where user_id = $1)', array[]::text[]),
      ('uex_watch_hits',            'user_id = $1',                              array[]::text[]),
      ('user_tiers',                'user_id = $1',                              array[]::text[]),
      ('mcp_grants',                'user_id = $1',                              array['token_hash'])
    ) as s(name, mine, without)
  loop
    execute format(
      'select coalesce(jsonb_agg(to_jsonb(t) - $2), ''[]''::jsonb) from %I t where %s',
      spec.name, spec.mine)
      into rows using uid, spec.without;
    tables := tables || jsonb_build_object(spec.name, rows);
  end loop;

  return jsonb_build_object(
    'format', 'bosun-export',
    'version', 1,
    'exported_at', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'account', uid,
    'about', 'Everything Bosun keeps under this account, each table by its name, each row as it is stored. '
          || 'Left out: three keys (the encrypted UEX key, an AI connection''s token hash, the UEX event token) '
          || 'and what belongs to an organisation as a whole. Ids of materials, items and places are the game data''s own.',
    'tables', tables
  );
end
$$;

revoke all on function export_my_data() from public, anon, authenticated;
grant execute on function export_my_data() to authenticated;
