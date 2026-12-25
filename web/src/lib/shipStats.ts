/**
 * The hull's base-stat lines (027), in the user's priority order:
 * career, size + dimensions, mass, speeds, cargo, personal inventory,
 * fuel tanks (hydrogen, quantum), hull HP. Anything payload-dependent
 * stays out — Bosun is not a loadout configurator. Shared by the ship page and its public twin.
 */
import type { VehicleRow, VehicleStatRow } from '@/types/crafting';

export function shipStatLines(
  vehicle: VehicleRow | undefined,
  vstats: readonly VehicleStatRow[],
): Array<[string, string]> {
  if (!vehicle) return [];
  const dim = (k: string): number | null =>
    vstats.find((s) => s.grp === 'sizes' && s.key === k)?.value_num ?? null;
  const fmt1 = (x: number): string => x.toLocaleString('en-US', { maximumFractionDigits: 1 });
  // tank capacities are the hull's (tanks are not swappable); a hull
  // with no tank of a kind (ground vehicles) carries 0 and gets no line
  const tank = (grp: string, key: string): string | null => {
    const v = vstats.find((s) => s.grp === grp && s.key === key)?.value_num ?? null;
    return v !== null && v > 0 ? `${v.toLocaleString('en-US', { maximumFractionDigits: 2 })} SCU` : null;
  };
  const dims =
    dim('length') !== null && dim('beam') !== null && dim('height') !== null
      ? `${fmt1(dim('length')!)}L × ${fmt1(dim('beam')!)}W × ${fmt1(dim('height')!)}H`
      : null;
  return (
    [
      ['Career', vehicle.career],
      ['Size', vehicle.size_label ? `${vehicle.size_label}${dims ? ` (${dims})` : ''}` : dims],
      ['Mass', vehicle.mass !== null ? `${Math.round(vehicle.mass).toLocaleString('en-US')} kg` : null],
      ['Speed SCM', vehicle.speed_scm !== null ? `${fmt1(vehicle.speed_scm)} m/s` : null],
      ['Speed max', vehicle.speed_max !== null ? `${fmt1(vehicle.speed_max)} m/s` : null],
      ['Cargo', vehicle.cargo_capacity ? `${vehicle.cargo_capacity} SCU` : null],
      ['Personal inventory', vehicle.personal_inventory_scu ? `${vehicle.personal_inventory_scu} SCU` : null],
      ['Hydrogen fuel', tank('fuel', 'capacity')],
      ['Quantum fuel', tank('quantum', 'quantum_fuel_capacity')],
      ['Hull HP', vehicle.health !== null ? Math.round(vehicle.health).toLocaleString('en-US') : null],
    ] as Array<[string, string | null]>
  ).filter((r): r is [string, string] => r[1] !== null);
}
