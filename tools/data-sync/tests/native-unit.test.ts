import { describe, expect, it } from 'vitest';
import { ITEM_NATIVE_UNIT, baseName, nativeUnits, type UnitMaterial } from '../src/native-unit.ts';
import { marketDiff } from '../src/market-diff.ts';

let n = 0;
const m = (name: string, over: Partial<UnitMaterial> = {}): UnitMaterial => ({
  uuid: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  name, kind: 'raw_resource', category: null, refines_to_uuid: null, has_harvestables: false, ...over,
});

describe('native unit (064)', () => {
  const iron = m('Iron (Metal)', { category: 'Metal' });
  const ironOre = m('Iron (Ore) (UnrefinedOres)', { category: 'Ore', refines_to_uuid: iron.uuid });
  const quant = m('Quantainium (Mineral)', { kind: 'refined', category: 'Mineral' });
  const quantRaw = m('Quantainium (Raw) (Raw_Minerals)', { category: 'Raw_Minerals', refines_to_uuid: quant.uuid });
  const scrap = m('Construction Materials (ProcessedGoods)', { kind: 'unknown', category: 'ProcessedGoods' });
  const salvage = m('Recycled Material Composite (ProcessedGoods)', { category: 'ProcessedGoods', refines_to_uuid: scrap.uuid });
  const dolivine = m('Dolivine (Mineral)', { category: 'Mineral' });
  const carinite = m('Carinite (Pure) (Mineral)', { category: 'Mineral' });
  const jaclium = m('Jaclium (Ore) (UnrefinedOres)', { category: 'Ore' });
  const saldynium = m('Saldynium (Ore) (UnrefinedOres)', { category: 'Ore' });
  const inert = m('Inert Materials (Mineral)', { kind: 'unknown', category: 'Mineral' });
  const prota = m('Prota (Organic)', { category: 'Organic', has_harvestables: true });
  const dung = m('Ranta Dung (Organic)', { category: 'Organic' });
  const mercury = m('Mercury (Metal)', { kind: 'unknown', category: 'Metal' });
  const all = [iron, ironOre, quant, quantRaw, scrap, salvage, dolivine, carinite, jaclium, saldynium, inert, prota, dung, mercury];
  const units = nativeUnits(all, ['Ranta Dung']);
  const of = (x: UnitMaterial) => { const u = units.get(x.uuid)!; return `${u.unit}/${u.rule}`; };

  it('what goes through the refinery travels in boxes — ore and what it refines to', () => {
    for (const x of [iron, ironOre, quant, quantRaw, scrap, salvage]) expect(of(x), x.name).toBe('scu/refinery');
  });
  it('every other graded material is a piece good, the three named ones included', () => {
    for (const x of [dolivine, carinite, jaclium, saldynium]) expect(of(x), x.name).toBe('piece/gem');
  });
  it('flat commodities keep 023\'s rule', () => {
    expect(of(prota)).toBe('piece/harvest');
    expect(of(dung)).toBe('piece/curated');
    expect(of(mercury)).toBe('scu/cargo');
    expect(of(inert)).toBe('scu/cargo'); // a refinery by-product riding the Mineral category
  });
  it('one answer per good, and every Stash item is a piece good', () => {
    expect(units.size).toBe(all.length);
    expect(ITEM_NATIVE_UNIT).toBe('piece');
    expect(baseName('Carinite (Pure) (Mineral)')).toBe('Carinite (Pure)');
  });

  it('the dry run reports piece cells and the SCU estimates that moved', () => {
    const est = (uuid: string, quality: number, unit: 'scu' | 'piece', unit_price: number) => ({
      commodity_uuid: uuid, quality, operation: 'sell' as const, unit, unit_price, price_per_scu: unit_price,
      blend_window: 'week' as const, game_version: '4.9', n_reliable: 0, n_unclassified: 3, n_storefront: 0,
      n_sold_out: 0, n_excluded: 0, spread: 0, unreliable: false, reason: null, benchmark: null,
      benchmark_days: 0, benchmark_patches: 0, lifetime_listings: 3,
    });
    const text = marketDiff({
      before: [{ commodity_uuid: iron.uuid, quality: 907, operation: 'sell', unit: 'scu', unit_price: 4_000_000, unreliable: false }],
      after: [est(iron.uuid, 907, 'scu', 4_400_000), est(iron.uuid, 950, 'scu', 9_000_000), est(dolivine.uuid, 901, 'piece', 80_000)],
      listings: [
        { unit: 'scu', per_scu_explicit: false, qty_pieces: null },
        { unit: 'unit', per_scu_explicit: true, qty_pieces: null },
        { unit: 'box', per_scu_explicit: false, qty_pieces: null },
        { unit: 'box', per_scu_explicit: false, qty_pieces: 20 },
        { unit: 'unit', per_scu_explicit: false, qty_pieces: null },
      ].map((l) => ({ ...l, native_unit: 'piece', reliability: 'unreliable', reason: 'unpriceable' }) as never),
      sellers: 10, sellersFlaggedBefore: 4, sellersFlaggedAfter: 1, tierBids: 2,
      nameByUuid: new Map(all.map((x) => [x.uuid, x.name])), units,
    });
    expect(text).toContain('piece, unpriceable — priced per SCU 2 · outside the band 2 · lot without a count 1');
    expect(text).toContain('accounts flagged: 4 now → 1 of 10');
    expect(text).toContain('Dolivine (Mineral) — 0 → 1');
    expect(text).toContain('q901:80,000');
    expect(text).toContain('moved 1 · appeared 1 · went 0');
    expect(text).toContain('Iron (Metal) q907 sell: 4,000,000 → 4,400,000 (+10 %)');
  });
});
