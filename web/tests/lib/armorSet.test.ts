import { mapPresetToSibling, setSiblingsOf, setSignatureOf } from '@/lib/armorSet';
import type { PresetValue } from '@/lib/api/presets';
import type { BlueprintRow, SlotOptionRow } from '@/types/crafting';

const bp = (uuid: string, key: string): BlueprintRow => ({
  uuid,
  key,
  output_item_uuid: `item-${uuid}`,
  craft_time_seconds: 60,
  is_available_by_default: false,
  unlocking_missions_count: 1,
  fab_type: 'armour',
  fab_subtype: null,
  source_state: 'now',
  incomplete: false,
});

// the Morozov-SH family, verified on live data 2026-09-15
const ARMS = bp('a', 'BP_CRAFT_rrs_specialist_heavy_arms_01_01_01');
const CORE = bp('c', 'BP_CRAFT_rrs_specialist_heavy_core_01_01_01');
const HELMET = bp('h', 'BP_CRAFT_rrs_specialist_heavy_helmet_01_01_01');
const LEGS = bp('l', 'BP_CRAFT_rrs_specialist_heavy_legs_01_01_01');
const ARMS_TERRACOTTA = bp('at', 'BP_CRAFT_rrs_specialist_heavy_arms_01_01_03');
const HARDSUIT = bp('hs', 'BP_CRAFT_cds_combat_superheavy_suit_01_01_01');
const OTHER_SET_LEGS = bp('ol', 'BP_CRAFT_orc_mkx_legs_01_01_01');

describe('setSignatureOf', () => {
  it('swaps the piece token for a wildcard', () => {
    expect(setSignatureOf(ARMS.key)).toBe('BP_CRAFT_rrs_specialist_heavy_*_01_01_01');
    expect(setSignatureOf(CORE.key)).toBe(setSignatureOf(LEGS.key));
  });

  it('keeps paint variants distinct — the suffix stays', () => {
    expect(setSignatureOf(ARMS_TERRACOTTA.key)).not.toBe(setSignatureOf(ARMS.key));
  });

  it('null for keys naming no piece (hardsuits, clothing)', () => {
    expect(setSignatureOf(HARDSUIT.key)).toBeNull();
    expect(setSignatureOf('BP_CRAFT_gys_jacket_01_01_01')).toBeNull();
  });

  it('matches whole segments only', () => {
    expect(setSignatureOf('BP_CRAFT_xyz_corex_01_01_01')).toBeNull();
  });
});

describe('setSiblingsOf', () => {
  const all = [ARMS, CORE, HELMET, LEGS, ARMS_TERRACOTTA, HARDSUIT, OTHER_SET_LEGS];

  it('groups the base pieces in body order, self included, variants out', () => {
    expect(setSiblingsOf(ARMS, all).map((b) => b.uuid)).toEqual(['h', 'c', 'a', 'l']);
  });

  it('a set-less blueprint stands alone', () => {
    expect(setSiblingsOf(HARDSUIT, all)).toEqual([HARDSUIT]);
  });
});

describe('mapPresetToSibling', () => {
  const opt = (
    blueprint_uuid: string,
    slot_ordinal: number,
    material_uuid: string,
  ): SlotOptionRow => ({
    blueprint_uuid,
    slot_ordinal,
    ordinal: 0,
    kind: 'resource',
    material_uuid,
    item_uuid: null,
    quantity: 0.07,
    min_quality: 0,
  });
  const values: ReadonlyMap<number, PresetValue> = new Map([
    [0, { min: 900, max: null }],
    [1, { min: 500, max: 700 }],
  ]);
  const src = [opt('a', 0, 'oura'), opt('a', 1, 'stileron'), opt('a', 2, 'coat')];

  it('carries 1:1 when every valued slot holds the same subject', () => {
    const tgt = [opt('c', 0, 'oura'), opt('c', 1, 'stileron'), opt('c', 2, 'coat')];
    expect(mapPresetToSibling(values, src, tgt)).toBe(values);
  });

  it('null on a mismatched material at one valued ordinal', () => {
    const tgt = [opt('c', 0, 'oura'), opt('c', 1, 'OTHER'), opt('c', 2, 'coat')];
    expect(mapPresetToSibling(values, src, tgt)).toBeNull();
  });

  it('null when a valued ordinal is missing on the sibling', () => {
    const tgt = [opt('c', 0, 'oura')];
    expect(mapPresetToSibling(values, src, tgt)).toBeNull();
  });

  it('unvalued slots may differ freely', () => {
    const tgt = [opt('c', 0, 'oura'), opt('c', 1, 'stileron'), opt('c', 2, 'DIFFERENT')];
    expect(mapPresetToSibling(values, src, tgt)).toBe(values);
  });
});
