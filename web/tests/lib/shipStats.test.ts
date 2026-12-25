import { describe, expect, it } from 'vitest';

import { shipStatLines } from '../../src/lib/shipStats';
import type { VehicleRow, VehicleStatRow } from '../../src/types/crafting';

const stat = (grp: string, key: string, value_num: number): VehicleStatRow => ({
  vehicle_uuid: 'v', grp, key, value_num, value_text: null,
});

const hull = {
  career: 'Transport', size_label: 'Medium', mass: 100000, speed_scm: 210, speed_max: 1100,
  cargo_capacity: 128, personal_inventory_scu: 3, health: 20000,
} as unknown as VehicleRow;

describe('shipStatLines — fuel tanks', () => {
  it('shows hydrogen and quantum tank capacity after the inventory, before hull HP', () => {
    const lines = shipStatLines(hull, [
      stat('fuel', 'capacity', 7.3),
      stat('fuel', 'intake_rate', 30),
      stat('quantum', 'quantum_fuel_capacity', 6.4),
    ]);
    expect(lines.map(([k]) => k).slice(-4)).toEqual([
      'Personal inventory', 'Hydrogen fuel', 'Quantum fuel', 'Hull HP',
    ]);
    expect(Object.fromEntries(lines)).toMatchObject({
      'Hydrogen fuel': '7.3 SCU',
      'Quantum fuel': '6.4 SCU',
    });
  });

  it('a hull with no tank of a kind gets no line for it', () => {
    const keys = shipStatLines(hull, [
      stat('fuel', 'capacity', 1.5),
      stat('quantum', 'quantum_fuel_capacity', 0),
    ]).map(([k]) => k);
    expect(keys).toContain('Hydrogen fuel');
    expect(keys).not.toContain('Quantum fuel');
    expect(shipStatLines(hull, []).map(([k]) => k)).not.toContain('Hydrogen fuel');
  });
});
