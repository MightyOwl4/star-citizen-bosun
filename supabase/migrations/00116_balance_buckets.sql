-- 00116 (059/061): the balance in candles finer than a day, for the
-- Wealth monitor's 7- and 30-day views. One row per p_hours-long
-- bucket of the player's CLOCK (logbook_tz; buckets start at local
-- midnight) that the balance moved in, over the last p_days days.
-- Unlike the daily candles this does not follow the session's day:
-- an hour is an hour.
--
-- Readings and — before the first reading — the estimate (00113) are
-- one stream of points, each with the balance before and after it, so
-- a bucket already opens where the previous point left the balance
-- (the daily functions leave that chaining to the client).
--
-- p_hours must divide a day (1, 2, 3, 4, 6, 8, 12); anything else
-- returns nothing. `bucket` is the local wall-clock start.

create function logbook_balance_buckets(p_hours integer, p_days integer)
returns table (bucket timestamp, opening bigint, low bigint, high bigint, closing bigint, readings integer, estimated boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  with tz as materialized (
    select public.logbook_tz() as name
  ), mine as materialized (
    select e.id, e.occurred_at, e.kind, e.payload
    from public.logbook_events e
    where e.user_id = (select auth.uid())
      and e.kind in ('balance', 'purchase', 'sale', 'commodity_trade', 'transfer')
  ), reading as (
    select m.id, m.occurred_at, (m.payload ->> 'balance')::bigint as balance
    from mine m
    where m.kind = 'balance' and m.payload ->> 'balance' ~ '^[0-9]{1,15}$'
  ), anchor as (
    select r.occurred_at, r.balance
    from reading r
    order by r.occurred_at, r.id
    limit 1
  ), raw as (
    select m.id, m.occurred_at,
           case m.kind when 'transfer' then m.payload ->> 'amount'
                       else coalesce(m.payload ->> 'total', m.payload ->> 'price') end as amount,
           case
             when m.kind = 'purchase' then -1
             when m.kind = 'sale' then 1
             when m.payload ->> 'direction' in ('bought', 'sent') then -1
             when m.payload ->> 'direction' in ('sold', 'received') then 1
           end as sign
    from mine m
    cross join anchor a
    where m.occurred_at < a.occurred_at
      and m.kind <> 'balance'
  ), mv as (
    select r.id, r.occurred_at, r.sign * round(r.amount::numeric)::bigint as moved
    from raw r
    where r.sign is not null and r.amount ~ '^[0-9]{1,15}(\.[0-9]{1,6})?$'
  ), w as (
    select mv.*,
           a.balance - coalesce(sum(mv.moved) over (order by mv.occurred_at desc, mv.id desc
                                                    rows between unbounded preceding and 1 preceding), 0) as after
    from mv cross join anchor a
  ), p as (
    select w.occurred_at, w.id,
           greatest(w.after - w.moved, 0) as before,
           greatest(w.after, 0) as after,
           true as est
    from w
    union all
    select r.occurred_at, r.id,
           coalesce(lag(r.balance) over (order by r.occurred_at, r.id), r.balance),
           r.balance,
           false
    from reading r
  ), b as (
    select date_trunc('day', l.t)
             + make_interval(hours => (extract(hour from l.t)::integer / p_hours) * p_hours) as bucket,
           p.*
    from p
    cross join tz
    cross join lateral (select p.occurred_at at time zone tz.name as t) l
    where p_hours in (1, 2, 3, 4, 6, 8, 12)
      and p.occurred_at >= now() - make_interval(days => least(greatest(p_days, 1), 90) + 1)
  )
  select b.bucket,
         (array_agg(b.before order by b.occurred_at, b.id))[1]::bigint,
         min(least(b.before, b.after))::bigint,
         max(greatest(b.before, b.after))::bigint,
         (array_agg(b.after order by b.occurred_at desc, b.id desc))[1]::bigint,
         count(*)::integer,
         bool_or(b.est)
  from b
  group by b.bucket
  order by b.bucket;
$$;

revoke all on function logbook_balance_buckets(integer, integer) from public, anon, authenticated;
grant execute on function logbook_balance_buckets(integer, integer) to authenticated;
