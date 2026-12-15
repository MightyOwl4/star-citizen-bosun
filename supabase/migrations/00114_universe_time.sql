-- 00114 (062): playtime is the time in the universe, not the time the
-- game ran. Inside a session (game started → closed) the desktop app
-- now marks each entry into the universe (`joined`) and each leave
-- (`left`); a span runs from an entry to the leave that follows it,
-- or to the session's end. Sessions recorded before the app sent
-- those — started before the account's first entry, holding none —
-- keep counting whole. Same shape as before; the day is still the
-- session's start day (060).

create or replace function logbook_playtime_daily()
returns table (day date, sessions integer, seconds bigint, longest bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with tz as materialized (
    select public.logbook_tz() as name
  ), tagged as (
    select e.id, e.occurred_at,
           (e.kind = 'session' and e.payload ->> 'phase' = 'started') as is_start,
           (e.kind = 'session' and e.payload ->> 'phase' = 'ended') as is_end,
           (e.kind = 'session' and e.payload ->> 'phase' = 'joined') as is_join,
           (e.kind = 'session' and e.payload ->> 'phase' = 'left') as is_left,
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
  ), marked as (
    -- within a session, every event carries the number of the entry
    -- it follows (0 = still at the menu)
    select t.sn, t.occurred_at, t.is_join, t.is_left,
           count(*) filter (where t.is_join)
             over (partition by t.sn order by t.occurred_at, t.id) as un
    from tagged t
    where t.sn > 0
  ), u as (
    select m.sn,
           min(m.occurred_at) filter (where m.is_join) as joined_at,
           min(m.occurred_at) filter (where m.is_left) as left_at
    from marked m
    where m.un > 0
    group by m.sn, m.un
  ), spans as (
    select u.sn,
           sum(greatest(extract(epoch from least(coalesce(u.left_at, s.ended_at), s.ended_at)
                                           - u.joined_at), 0)) as seconds
    from u join s on s.sn = u.sn
    group by u.sn
  ), first_join as (
    select min(u.joined_at) as at from u
  ), per as (
    select s.started_at,
           case
             when spans.sn is not null then spans.seconds
             -- recorded by an app that did not mark the universe yet
             when f.at is null or s.started_at < f.at then extract(epoch from s.ended_at - s.started_at)
             else 0
           end as seconds
    from s
    cross join first_join f
    left join spans on spans.sn = s.sn
  )
  select (per.started_at at time zone tz.name)::date,
         count(*)::integer,
         sum(per.seconds)::bigint,
         max(per.seconds)::bigint
  from per cross join tz
  where per.seconds > 0
  group by 1
  order by 1;
$$;
