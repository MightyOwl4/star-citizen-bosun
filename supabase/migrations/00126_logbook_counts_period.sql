-- Most loved ship / Home sweet home get a period: the two counting
-- functions take an optional number of days to look back. Without it
-- they count everything the logbook holds, which is 90 days at most
-- (logbook_prune) — so there is no "all time" to offer here.
--
-- A new parameter list is a new function: the old ones are dropped
-- first, or PostgREST would see two candidates. A call without the
-- argument (the web before this release) still resolves to these.

drop function logbook_ship_counts ();
drop function logbook_place_counts ();

create function logbook_ship_counts(p_days integer default null)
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
    and (p_days is null or e.occurred_at >= now() - make_interval(days => p_days))
  group by 1
  order by 2 desc, 1;
$$;

create function logbook_place_counts(p_days integer default null)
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
    and (p_days is null or e.occurred_at >= now() - make_interval(days => p_days))
  group by 1
  order by 2 desc, 1;
$$;

-- hosted projects default-grant new functions to the API roles
revoke all on function logbook_ship_counts (integer) from public, anon, authenticated;
revoke all on function logbook_place_counts (integer) from public, anon, authenticated;
grant execute on function logbook_ship_counts (integer) to authenticated;
grant execute on function logbook_place_counts (integer) to authenticated;
