-- 00112 (060): the session summaries were slow enough to time out.
-- logbook_tz() looked the zone up in pg_timezone_names — a view that
-- reads the zone files, ~46 ms a call — and the planner ran it once
-- per session and per balance reading (113 sessions ≈ 5 s). Now the
-- zone is checked by using it (a failed conversion means UTC) and is
-- resolved ONCE per request; sessions are found in a single ordered
-- pass over the caller's events instead of two scans per session.

create or replace function logbook_tz()
returns text
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_zone text;
begin
  select s.value into v_zone
  from public.user_settings s
  where s.user_id = (select auth.uid()) and s.key = 'timezone';
  if v_zone is null or v_zone = '' then
    return 'UTC';
  end if;
  -- a name Postgres does not know raises here
  perform now() at time zone v_zone;
  return v_zone;
exception when others then
  return 'UTC';
end;
$$;

-- Every event carries the number of the session it falls in: how many
-- starts came at or before it (0 = before any known session).
create or replace function logbook_sessions()
returns table (started_at timestamptz, ended_at timestamptz, day date, closed boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  with tz as materialized (
    select public.logbook_tz() as name
  ), tagged as (
    select e.occurred_at,
           (e.kind = 'session' and e.payload ->> 'phase' = 'started') as is_start,
           (e.kind = 'session' and e.payload ->> 'phase' = 'ended') as is_end,
           count(*) filter (where e.kind = 'session' and e.payload ->> 'phase' = 'started')
             over (order by e.occurred_at,
                            (e.kind = 'session' and e.payload ->> 'phase' = 'started') desc,
                            e.id) as sn
    from public.logbook_events e
    where e.user_id = (select auth.uid())
  ), s as (
    select min(t.occurred_at) filter (where t.is_start) as started_at,
           coalesce(min(t.occurred_at) filter (where t.is_end), max(t.occurred_at)) as ended_at,
           bool_or(t.is_end) as closed
    from tagged t
    where t.sn > 0
    group by t.sn
  )
  select s.started_at, s.ended_at, (s.started_at at time zone tz.name)::date, s.closed
  from s cross join tz
  order by s.started_at;
$$;

create or replace function logbook_balance_daily()
returns table (day date, opening bigint, low bigint, high bigint, closing bigint, readings integer)
language sql
stable
security invoker
set search_path = ''
as $$
  with tz as materialized (
    select public.logbook_tz() as name
  ), tagged as (
    select e.id, e.occurred_at, e.kind, e.payload,
           (e.kind = 'session' and e.payload ->> 'phase' = 'started') as is_start,
           (e.kind = 'session' and e.payload ->> 'phase' = 'ended') as is_end,
           count(*) filter (where e.kind = 'session' and e.payload ->> 'phase' = 'started')
             over (order by e.occurred_at,
                            (e.kind = 'session' and e.payload ->> 'phase' = 'started') desc,
                            e.id) as sn
    from public.logbook_events e
    where e.user_id = (select auth.uid())
  ), s as (
    select t.sn,
           min(t.occurred_at) filter (where t.is_start) as started_at,
           coalesce(min(t.occurred_at) filter (where t.is_end), max(t.occurred_at)) as ended_at
    from tagged t
    where t.sn > 0
    group by t.sn
  ), r as (
    -- the reading's session day, else its own local date
    select (coalesce(case when t.occurred_at <= s.ended_at then s.started_at end, t.occurred_at)
              at time zone tz.name)::date as day,
           (t.payload ->> 'balance')::bigint as balance,
           t.occurred_at, t.id
    from tagged t
    cross join tz
    left join s on s.sn = t.sn
    where t.kind = 'balance'
      and t.payload ->> 'balance' ~ '^[0-9]{1,15}$'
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
