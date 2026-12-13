-- 00109 (056): the logbook kind `refinery_order` is renamed `ore_sale`.
-- The game writes its SShopRefineryRequest line when ore is SOLD at a
-- refinery's ore terminal; a refinery work order writes no line at all
-- (measured 2026-12-13: three work orders, no line; one sale, one
-- line). The name follows what the event is.
--
-- Desktop apps up to 0.5.1 still send `refinery_order`: a trigger
-- stores it under the new name, so no released build is refused.

alter table logbook_events drop constraint logbook_events_kind_check;

update logbook_events set kind = 'ore_sale' where kind = 'refinery_order';

alter table logbook_events add constraint logbook_events_kind_check check (kind in (
  'location', 'balance',
  'ship_boarded', 'ship_left', 'ship_called', 'ship_stored',
  'item_moved', 'cargo_left',
  'purchase', 'sale', 'commodity_trade', 'ore_sale', 'transfer',
  'commodity_listing'
));

create function logbook_events_old_kind() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.kind = 'refinery_order' then
    new.kind := 'ore_sale';
  end if;
  return new;
end;
$$;
revoke execute on function logbook_events_old_kind() from public, anon, authenticated;

create trigger logbook_events_old_kind
  before insert on logbook_events
  for each row execute function logbook_events_old_kind();
