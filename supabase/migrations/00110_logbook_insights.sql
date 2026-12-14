-- 00110 (059): the Logbook section's summaries — read-only aggregates
-- over the caller's own logbook. Security INVOKER: the row policy on
-- logbook_events already limits every read to the caller's rows; the
-- user_id filter is there for the index. Aggregated here because 90
-- days of events pass the API's 1000-row response cap.

-- One row per UTC day that has a balance reading.
create function logbook_balance_daily()
returns table (day date, opening bigint, low bigint, high bigint, closing bigint, readings integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select r.day,
         (array_agg(r.balance order by r.occurred_at, r.id))[1],
         min(r.balance),
         max(r.balance),
         (array_agg(r.balance order by r.occurred_at desc, r.id desc))[1],
         count(*)::integer
  from (
    select (e.occurred_at at time zone 'UTC')::date as day,
           (e.payload ->> 'balance')::bigint as balance,
           e.occurred_at, e.id
    from public.logbook_events e
    where e.user_id = (select auth.uid())
      and e.kind = 'balance'
      and e.payload ->> 'balance' ~ '^[0-9]{1,15}$'
  ) r
  group by r.day
  order by r.day;
$$;

-- Ships by how often they were boarded; `borrowed` = someone else's.
create function logbook_ship_counts()
returns table (ship text, boardings bigint, borrowed bigint, last_at timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  select e.payload ->> 'ship',
         count(*),
         count(*) filter (where coalesce(e.payload ->> 'owner', '') <> ''),
         max(e.occurred_at)
  from public.logbook_events e
  where e.user_id = (select auth.uid())
    and e.kind = 'ship_boarded'
    and coalesce(e.payload ->> 'ship', '') <> ''
  group by 1
  order by 2 desc, 1;
$$;

-- Places by how often the player arrived there, by the game's code.
create function logbook_place_counts()
returns table (code text, arrivals bigint, last_at timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  select e.payload ->> 'code',
         count(*),
         max(e.occurred_at)
  from public.logbook_events e
  where e.user_id = (select auth.uid())
    and e.kind = 'location'
    and e.payload ->> 'phase' = 'arrived'
    and coalesce(e.payload ->> 'code', '') <> ''
  group by 1
  order by 2 desc, 1;
$$;

-- hosted projects default-grant new functions to the API roles
revoke all on function logbook_balance_daily () from public, anon, authenticated;
revoke all on function logbook_ship_counts () from public, anon, authenticated;
revoke all on function logbook_place_counts () from public, anon, authenticated;
grant execute on function logbook_balance_daily () to authenticated;
grant execute on function logbook_ship_counts () to authenticated;
grant execute on function logbook_place_counts () to authenticated;
