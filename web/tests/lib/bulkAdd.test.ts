import { describe, expect, it } from 'vitest';
import { buildBulkPayloads, type BulkEntry } from '@/lib/bulkAdd';

const STIL = { kind: 'material' as const, uuid: 'm-1', name: 'Stileron' };
const GEM = { kind: 'item' as const, uuid: 'i-1', name: 'Hadanite' };

describe('buildBulkPayloads', () => {
  it('converts cSCU to SCU for materials, never for items', () => {
    const entries: BulkEntry[] = [
      { subject: STIL, quality: 330, qty: 986 },
      { subject: GEM, quality: 200, qty: 3 },
    ];
    const out = buildBulkPayloads(entries, 'cscu', 'loc-1', '4.9.0');
    expect(out).toEqual([
      expect.objectContaining({
        material_uuid: 'm-1', item_uuid: null, quality: 330,
        quantity: 9.86, unit: 'scu',
      }),
      expect.objectContaining({
        material_uuid: null, item_uuid: 'i-1', quality: 200,
        quantity: 3, unit: 'count',
      }),
    ]);
  });

  it('piece-counted MATERIALS (gems like Sadaryx) ignore the cSCU divisor', () => {
    // the Materials view holds gems under the material uuid but counts
    // them in pieces — 5 Sadaryx must never become 0.05 (2026-08-20)
    const SADARYX = { kind: 'material' as const, uuid: 'm-sad', name: 'Sadaryx', unit: 'count' as const };
    const out = buildBulkPayloads(
      [{ subject: SADARYX, quality: 865, qty: 5 }], 'cscu', 'loc-1', '4.9.0',
    );
    expect(out[0]).toEqual(
      expect.objectContaining({ material_uuid: 'm-sad', quantity: 5 }),
    );
  });

  it('scu mode passes material quantities through', () => {
    const out = buildBulkPayloads(
      [{ subject: STIL, quality: 681, qty: 2.88 }], 'scu', 'loc-1', '4.9.0',
    );
    expect(out[0].quantity).toBe(2.88);
  });

  it('merges duplicate (subject, quality) rows by summing', () => {
    const out = buildBulkPayloads(
      [
        { subject: STIL, quality: 330, qty: 100 },
        { subject: STIL, quality: 330, qty: 50 },
        { subject: STIL, quality: 681, qty: 25 },
      ],
      'cscu', 'loc-1', '4.9.0',
    );
    expect(out).toHaveLength(2);
    expect(out[0].quantity).toBe(1.5);
    expect(out[1].quantity).toBe(0.25);
  });
});
