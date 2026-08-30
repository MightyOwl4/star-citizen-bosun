/**
 * Item history (031), pure: audit rows → view rows, filters, labels.
 */
import type { Channel, RefKind } from '@/lib/api/channel';
import { placeLabel, type PlaceName } from '@/lib/locationNames';
import type { ItemRow } from '@/types/crafting';
import type { HoldingChangeRow } from '@/types/materials';

export const CHANNELS: readonly Channel[] = [
  'added',
  'edited',
  'deleted',
  'trade',
  'transit',
  'craft',
  'uncraft',
  'patch',
  'equip',
  'lost',
];

export const CHANNEL_LABEL: Record<Channel, string> = {
  added: 'added',
  edited: 'edited',
  deleted: 'deleted',
  trade: 'trade',
  transit: 'transit',
  craft: 'crafted',
  uncraft: 'craft undone',
  patch: 'patch roll',
  equip: 'equip',
  lost: 'lost',
};

export interface HistoryRow {
  id: number;
  at: string;
  itemUuid: string;
  itemName: string;
  quality: number | null;
  locationUuid: string;
  place: string;
  /** signed change in units; null when nothing moved (a re-save) */
  delta: number | null;
  after: number | null;
  channel: Channel;
  ref: { kind: RefKind; id: number } | null;
  note: string | null;
}

export function historyRows(
  changes: readonly HoldingChangeRow[],
  itemsByUuid: Map<string, ItemRow>,
  placeNames: Map<string, PlaceName>,
): HistoryRow[] {
  const out: HistoryRow[] = [];
  for (const c of changes) {
    if (!c.item_uuid) continue;
    const before = c.quantity_before === null ? 0 : Number(c.quantity_before);
    const after = c.quantity_after === null ? 0 : Number(c.quantity_after);
    const delta = after - before;
    out.push({
      id: c.id,
      at: c.changed_at,
      itemUuid: c.item_uuid,
      itemName: itemsByUuid.get(c.item_uuid)?.name ?? '(unknown item)',
      quality: c.quality,
      locationUuid: c.location_uuid,
      place: placeLabel(placeNames, c.location_uuid),
      delta: delta === 0 ? null : delta,
      after: c.quantity_after === null ? null : after,
      channel: c.channel,
      ref: c.ref_kind && c.ref_id !== null ? { kind: c.ref_kind, id: Number(c.ref_id) } : null,
      note: c.note,
    });
  }
  return out;
}

export interface HistoryFilter {
  item: string | null;
  channel: Channel | null;
  query: string;
}

export function filterHistory(rows: readonly HistoryRow[], f: HistoryFilter): HistoryRow[] {
  const q = f.query.trim().toLowerCase();
  return rows.filter(
    (r) =>
      (f.item === null || r.itemUuid === f.item) &&
      (f.channel === null || r.channel === f.channel) &&
      (q === '' ||
        r.itemName.toLowerCase().includes(q) ||
        r.place.toLowerCase().includes(q) ||
        (r.note ?? '').toLowerCase().includes(q)),
  );
}

/** where a reference leads */
export function refPath(ref: { kind: RefKind; id: number }): string {
  switch (ref.kind) {
    case 'trade':
      return '/trade/log';
    case 'transit':
      return '/storage/logistics';
    case 'craft':
      return '/wishlist/log';
  }
}

export function refLabel(ref: { kind: RefKind; id: number }): string {
  return `${ref.kind} #${ref.id}`;
}
