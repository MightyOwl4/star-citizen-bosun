-- 058 Pending actions: the logbook proposes a trade, the player
-- records or dismisses it. Pending is DERIVED on read (commodity
-- trade events − trades tied to one − dismissals − trades that match
-- by hand), so only two facts are stored: which event a trade was
-- recorded from, and which events the player dismissed.

-- A trade recorded from a pending action remembers its event. The
-- logbook is pruned at 90 days and can be deleted: the trade stays,
-- the link goes.
alter table trades
  add column logbook_event_id bigint references logbook_events (id) on delete set null;
create unique index trades_by_logbook_event on trades (logbook_event_id)
  where logbook_event_id is not null;

-- Only one's own event: runs with the caller's rights, so RLS on
-- logbook_events already hides everyone else's.
create function trades_own_logbook_event()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.logbook_event_id is not null and not exists (
    select 1 from logbook_events e
    where e.id = new.logbook_event_id and e.user_id = new.user_id
  ) then
    raise exception 'not your logbook event';
  end if;
  return new;
end;
$$;
revoke execute on function trades_own_logbook_event () from public, anon, authenticated;

create trigger trades_own_logbook_event
  before insert or update of logbook_event_id on trades
  for each row execute function trades_own_logbook_event ();

create table pending_dismissals (
  user_id uuid not null references users (id) on delete cascade,
  event_id bigint not null references logbook_events (id) on delete cascade,
  dismissed_at timestamptz not null default now(),
  primary key (user_id, event_id)
);

alter table pending_dismissals enable row level security;
create policy "own rows read" on pending_dismissals
  for select to authenticated
  using (user_id = (select auth.uid()));
create policy "own rows dismiss" on pending_dismissals
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from logbook_events e
      where e.id = event_id and e.user_id = (select auth.uid())
    )
  );
create policy "own rows restore" on pending_dismissals
  for delete to authenticated
  using (user_id = (select auth.uid()));
grant select, insert, delete on pending_dismissals to authenticated;
