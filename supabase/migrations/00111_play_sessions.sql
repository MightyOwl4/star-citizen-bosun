-- 00111 (060): play sessions and the player's own day.
--
-- The desktop app sends a `session` event when the game's log starts
-- and when it ends. The summaries use them to put a whole session —
-- and the balance read during it — on the day it STARTED in the
-- player's time zone, and to count playtime. The zone is the browser's,
-- saved by the web app in user_settings (key `timezone`); none saved
-- means UTC, which is how 00110 behaved.

alter table logbook_events drop constraint logbook_events_kind_check;
alter table logbook_events add constraint logbook_events_kind_check check (kind in (
  'location', 'balance',
  'ship_boarded', 'ship_left', 'ship_called', 'ship_stored',
  'item_moved', 'cargo_left',
  'purchase', 'sale', 'commodity_trade', 'ore_sale', 'transfer',
  'commodity_listing',
  'session'
));

-- The caller's saved time zone when Postgres knows it, else UTC.
create function logbook_tz()
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(
    (select z.name
     from public.user_settings s
     join pg_catalog.pg_timezone_names z on z.name = s.value
     where s.user_id = (select auth.uid()) and s.key = 'timezone'),
    'UTC');
$$;

-- The caller's sessions. The end is the `ended` event when one was
-- sent; otherwise the next start cuts the session and it is taken to
-- have ended at the last event before that (the last event so far,
-- for the one still running).
create function logbook_sessions()
returns table (started_at timestamptz, ended_at timestamptz, day date, closed boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  with mine as materialized (
    select e.occurred_at, e.kind, e.payload ->> 'phase' as phase
    from public.logbook_events e
    where e.user_id = (select auth.uid())
  ), starts as (
    select m.occurred_at as s, lead(m.occurred_at) over (order by m.occurred_at) as next_s
    from mine m
    where m.kind = 'session' and m.phase = 'started'
  )
  select st.s,
         coalesce(x.ended, y.last_seen, st.s),
         (st.s at time zone public.logbook_tz())::date,
         x.ended is not null
  from starts st
  left join lateral (
    select min(m.occurred_at) as ended
    from mine m
    where m.kind = 'session' and m.phase = 'ended'
      and m.occurred_at >= st.s and (st.next_s is null or m.occurred_at < st.next_s)
  ) x on true
  left join lateral (
    select max(m.occurred_at) as last_seen
    from mine m
    where m.occurred_at >= st.s and (st.next_s is null or m.occurred_at < st.next_s)
  ) y on true
  order by st.s;
$$;

-- One row per day with a balance reading — the PLAYER's day: the day
-- of the session the reading was taken in, else its own local date.
create or replace function logbook_balance_daily()
returns table (day date, opening bigint, low bigint, high bigint, closing bigint, readings integer)
language sql
stable
security invoker
set search_path = ''
as $$
  with sessions as materialized (
    select s.started_at, s.ended_at, s.day from public.logbook_sessions() s
  ), r as (
    select coalesce(
             (select s.day from sessions s
              where s.started_at <= e.occurred_at and e.occurred_at <= s.ended_at
              order by s.started_at desc limit 1),
             (e.occurred_at at time zone public.logbook_tz())::date) as day,
           (e.payload ->> 'balance')::bigint as balance,
           e.occurred_at, e.id
    from public.logbook_events e
    where e.user_id = (select auth.uid())
      and e.kind = 'balance'
      and e.payload ->> 'balance' ~ '^[0-9]{1,15}$'
  )
  select r.day,
         (array_agg(r.balance order by r.occurred_at, r.id))[1],
         min(r.balance),
         max(r.balance),
         (array_agg(r.balance order by r.occurred_at desc, r.id desc))[1],
         count(*)::integer
  from r
  group by r.day
  order by r.day;
$$;

-- Playtime per day: a session counts, whole, for the day it started.
create function logbook_playtime_daily()
returns table (day date, sessions integer, seconds bigint, longest bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select s.day,
         count(*)::integer,
         sum(extract(epoch from s.ended_at - s.started_at))::bigint,
         max(extract(epoch from s.ended_at - s.started_at))::bigint
  from public.logbook_sessions() s
  group by s.day
  order by s.day;
$$;

-- hosted projects default-grant new functions to the API roles
revoke all on function logbook_tz () from public, anon, authenticated;
revoke all on function logbook_sessions () from public, anon, authenticated;
revoke all on function logbook_playtime_daily () from public, anon, authenticated;
grant execute on function logbook_tz () to authenticated;
grant execute on function logbook_sessions () to authenticated;
grant execute on function logbook_playtime_daily () to authenticated;
