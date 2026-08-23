/**
 * One resolver for "where is it" (027): catalog locations and the
 * user's ships share the holdings.location_uuid column, so every place
 * that names a location must know both.
 */
import { shipDisplayName, type FleetShip } from '@/lib/api/fleet';
import type { LocationRow, VehicleRow } from '@/types/crafting';

export interface PlaceName {
  name: string;
  kind: 'location' | 'ship';
}

export function buildPlaceNames(
  locations: readonly LocationRow[],
  fleet: readonly FleetShip[],
  vehiclesByUuid: Map<string, VehicleRow>,
): Map<string, PlaceName> {
  const out = new Map<string, PlaceName>();
  for (const l of locations) out.set(l.uuid, { name: l.name, kind: 'location' });
  for (const s of fleet) {
    out.set(s.id, { name: shipDisplayName(s, vehiclesByUuid.get(s.vehicle_uuid)), kind: 'ship' });
  }
  return out;
}

/** "aboard Prospector" for ships, the plain name for locations */
export function placeLabel(names: Map<string, PlaceName>, uuid: string): string {
  const p = names.get(uuid);
  if (!p) return '(unknown location)';
  return p.kind === 'ship' ? `aboard ${p.name}` : p.name;
}
