/**
 * Bulk add-holdings helpers (pure — unit tested): converts dialog rows
 * into UpsertHoldingInput payloads, applying the SCU/cSCU unit mode to
 * material rows (items always count in pieces) and merging duplicate
 * (subject, quality) rows by summing quantities.
 */
import type { UpsertHoldingInput } from '@/lib/api/materials';
import { round2 } from '@/lib/quantity';

export type BulkUnitMode = 'scu' | 'cscu';

export interface BulkSubject {
  kind: 'material' | 'item';
  uuid: string;
  name: string;
  /** material subjects counted in PIECES (hand-gathered gems) — the
   * SCU/cSCU mode never touches them; absent = SCU */
  unit?: 'scu' | 'count';
}

export interface BulkEntry {
  subject: BulkSubject;
  /** always known — unknown-quality stock is never recorded (2026-07-22) */
  quality: number;
  qty: number;
}


export function buildBulkPayloads(
  entries: BulkEntry[],
  unitMode: BulkUnitMode,
  locationUuid: string,
  recordedBuild: string,
): UpsertHoldingInput[] {
  const merged = new Map<string, UpsertHoldingInput>();
  for (const e of entries) {
    const isMaterial = e.subject.kind === 'material';
    const inScu = isMaterial && (e.subject.unit ?? 'scu') === 'scu';
    const quantity = inScu && unitMode === 'cscu' ? e.qty / 100 : e.qty;
    const key = `${e.subject.kind}:${e.subject.uuid}:${e.quality}`;
    const existing = merged.get(key);
    if (existing) {
      existing.quantity = round2(existing.quantity + quantity);
    } else {
      merged.set(key, {
        material_uuid: isMaterial ? e.subject.uuid : null,
        item_uuid: isMaterial ? null : e.subject.uuid,
        location_uuid: locationUuid,
        quality: e.quality,
        quantity: round2(quantity),
        unit: isMaterial ? 'scu' : 'count',
        recorded_build: recordedBuild,
      });
    }
  }
  return [...merged.values()];
}
