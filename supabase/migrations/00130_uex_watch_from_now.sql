-- 072 follow-up: a watch reports only what arrives after it starts.
--
-- 00128 let a new watch look back over the 48 hours of listings kept
-- and show what already answered it. With UEX's review delay a
-- listing's own date can be hours older than its arrival, so those
-- rows read as stale finds. The look-back goes: a new watch starts at
-- the feed's top and is silent until something new arrives.
--
-- The same holds for a watch that was not watching: one that lapsed
-- or was paused and is renewed starts again at the feed's top, and
-- does not report what arrived while it was off.
--
-- uex_watch_collect keeps its p_lookback parameter (no second
-- overload); nothing calls it with true any more.

create or replace function uex_watches_start()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_top bigint;
begin
  select coalesce(max(seq), 0) into v_top from uex_feed_listings;
  if tg_op = 'INSERT' then
    insert into uex_watch_state (watch_id, cursor_seq, checked_at)
    values (new.id, v_top, now());
  elsif old.expires_at <= now() and new.expires_at > now() then
    update uex_watch_state set cursor_seq = v_top, checked_at = now()
    where watch_id = new.id;
  end if;
  return null;
end;
$$;
revoke all on function uex_watches_start () from public, anon, authenticated;

drop trigger uex_watches_start on uex_watches;
create trigger uex_watches_start
  after insert or update on uex_watches
  for each row execute function uex_watches_start ();
