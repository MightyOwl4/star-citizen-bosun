import { describe, expect, it } from 'vitest';
import { buildSlotMeta } from '@/lib/slotMeta';
import type { SlotModifierRow, SlotRow } from '@/types/crafting';

const slot = (ordinal: number): SlotRow => ({ blueprint_uuid: 'bp', ordinal, name: `s${ordinal}` });
const mod = (slot_ordinal: number, property_key: string): SlotModifierRow =>
  ({ blueprint_uuid: 'bp', slot_ordinal, ordinal: 0, property_key, start_quality: 0, end_quality: 1000, modifier_at_start: 0.9, modifier_at_end: 1.1 });

describe('buildSlotMeta', () => {
  it('counts the slot’s DISTINCT moved properties (the Riccite 3-axis frame)', () => {
    const meta = buildSlotMeta('bp', [slot(0), slot(1)], [
      mod(0, 'weapon_recoil_kick'), mod(0, 'weapon_recoil_handling'), mod(0, 'weapon_recoil_smoothness'),
      mod(0, 'weapon_recoil_kick'), // a second segment of the same key is not a new effect
      mod(1, 'weapon_firerate'),
    ], new Map(), 'WeaponPersonal');
    expect(meta.get(0)!.movedKeyCount).toBe(3);
    expect(meta.get(0)!.key).toBe('weapon_recoil_kick'); // the curated headline
    expect(meta.get(1)!.movedKeyCount).toBe(1);
  });
});
