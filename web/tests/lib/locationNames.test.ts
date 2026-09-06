import { buildPlaceNames, placeLabel } from '@/lib/locationNames';
import type { FleetShip } from '@/lib/api/fleet';
import type { LocationRow, VehicleRow } from '@/types/crafting';

it('names catalog locations and ships from one map', () => {
  const locations = [{ uuid: 'loc-a', name: 'Area 18' } as LocationRow];
  const fleet: FleetShip[] = [
    { id: 'ship-1', user_id: 'u', vehicle_uuid: 'v', name: '', recorded_build: '4.9', created_at: '', position: null, group_label: '' },
    { id: 'ship-2', user_id: 'u', vehicle_uuid: 'v', name: 'Mining Alt', recorded_build: '4.9', created_at: '', position: null, group_label: '' },
  ];
  const vehicles = new Map([['v', { uuid: 'v', name: 'MISC Prospector' } as VehicleRow]]);
  const names = buildPlaceNames(locations, fleet, vehicles);
  expect(placeLabel(names, 'loc-a')).toBe('Area 18');
  expect(placeLabel(names, 'ship-1')).toBe('aboard MISC Prospector');
  // the model always leads — the title alone can't tell two hulls apart
  expect(placeLabel(names, 'ship-2')).toBe('aboard MISC Prospector · Mining Alt');
  expect(placeLabel(names, 'nope')).toBe('(unknown location)');
});

it('the worn locker kit is a place too — labeled plainly "worn" (035)', () => {
  const names = buildPlaceNames([], [], new Map(), 'worn-kit-1');
  expect(placeLabel(names, 'worn-kit-1')).toBe('worn');
  expect(names.get('worn-kit-1')?.kind).toBe('worn');
  // absent id (locker never used) adds nothing
  expect(buildPlaceNames([], [], new Map(), null).size).toBe(0);
});
