-- 00113 (061): the balance before the first telemetry reading,
-- estimated. Walking back from that reading, every logbook event
-- that carries an amount is undone: purchases and bought commodities
-- add their total back, sales and received aUEC take it away. One
-- row per player's day (060), shaped like logbook_balance_daily.
-- Without a reading there is no anchor and no rows.

create function logbook_balance_estimate_daily()
returns table (day date, opening bigint, low bigint, high bigint, closing bigint, movements integer)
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
  ), anchor as (
    select t.occurred_at, (t.payload ->> 'balance')::bigint as balance
    from tagged t
    where t.kind = 'balance' and t.payload ->> 'balance' ~ '^[0-9]{1,15}$'
    order by t.occurred_at, t.id
    limit 1
  ), raw as (
    select t.id, t.occurred_at, t.sn,
           -- a purchase or sale from an app before 0.5 names its total `price`
           case t.kind when 'transfer' then t.payload ->> 'amount'
                       else coalesce(t.payload ->> 'total', t.payload ->> 'price') end as amount,
           case
             when t.kind = 'purchase' then -1
             when t.kind = 'sale' then 1
             when t.payload ->> 'direction' in ('bought', 'sent') then -1
             when t.payload ->> 'direction' in ('sold', 'received') then 1
           end as sign
    from tagged t
    cross join anchor a
    where t.occurred_at < a.occurred_at
      and t.kind in ('purchase', 'sale', 'commodity_trade', 'transfer')
  ), m as (
    select r.id, r.occurred_at, r.sn, r.sign * round(r.amount::numeric)::bigint as moved
    from raw r
    where r.sign is not null and r.amount ~ '^[0-9]{1,15}(\.[0-9]{1,6})?$'
  ), w as (
    -- the balance right after each movement: the anchor less
    -- everything that moved later
    select m.*,
           a.balance - coalesce(sum(m.moved) over (order by m.occurred_at desc, m.id desc
                                                   rows between unbounded preceding and 1 preceding), 0) as after
    from m cross join anchor a
  ), v as (
    select (coalesce(case when w.occurred_at <= s.ended_at then s.started_at end, w.occurred_at)
              at time zone tz.name)::date as day,
           w.occurred_at, w.id,
           greatest(w.after - w.moved, 0) as before,
           greatest(w.after, 0) as after
    from w
    cross join tz
    left join s on s.sn = w.sn
  )
  select v.day,
         (array_agg(v.before order by v.occurred_at, v.id))[1]::bigint,
         min(least(v.before, v.after))::bigint,
         max(greatest(v.before, v.after))::bigint,
         (array_agg(v.after order by v.occurred_at desc, v.id desc))[1]::bigint,
         count(*)::integer
  from v
  group by v.day
  order by v.day;
$$;

revoke all on function logbook_balance_estimate_daily() from public, anon, authenticated;
grant execute on function logbook_balance_estimate_daily() to authenticated;
