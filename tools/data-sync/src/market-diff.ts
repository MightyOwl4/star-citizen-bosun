/**
 * The dry run's report (feature 064): what a market day WOULD publish
 * against what is published now. Pure text, no DB — the owner reads
 * it before a change to the rules is let loose on the history.
 */
import type { EstimateRow, ListingRow } from './market.ts';
import type { NativeUnitRow } from './native-unit.ts';

export interface PublishedEstimate {
  commodity_uuid: string;
  quality: number;
  operation: 'buy' | 'sell';
  unit: 'scu' | 'piece';
  unit_price: number;
  unreliable: boolean;
}

export interface MarketDiffInput {
  before: PublishedEstimate[];
  after: EstimateRow[];
  listings: ListingRow[];
  sellers: number;
  sellersFlaggedBefore: number;
  sellersFlaggedAfter: number;
  tierBids: number;
  nameByUuid: Map<string, string>;
  units: Map<string, NativeUnitRow>;
}

/** an SCU estimate that moved by less than this is the daily drift, not the rules */
export const MOVED_SHARE = 0.01;
const MAX_LINES = 40;
const LOT_UNITS = new Set(['pack', 'box', 'crate', 'stack', 'set']);

const key = (e: { commodity_uuid: string; quality: number; operation: string }): string =>
  `${e.commodity_uuid}|${e.quality}|${e.operation}`;
const auec = (n: number): string => Math.round(n).toLocaleString('en-US');

export function marketDiff(input: MarketDiffInput): string {
  const { before, after, listings, nameByUuid, units } = input;
  const name = (uuid: string): string => nameByUuid.get(uuid) ?? uuid;
  const unitOf = (uuid: string): 'scu' | 'piece' => units.get(uuid)?.unit ?? 'scu';
  const lines: string[] = [];

  lines.push('== storefront verdict');
  lines.push(
    `   accounts flagged: ${input.sellersFlaggedBefore} now → ${input.sellersFlaggedAfter} of ${input.sellers}`,
  );

  lines.push('== listings by native unit and verdict');
  for (const unit of ['scu', 'piece'] as const) {
    const ls = listings.filter((l) => (l.native_unit ?? 'scu') === unit);
    const by = new Map<string, number>();
    for (const l of ls) {
      const k = l.reliability === 'unreliable' ? (l.reason ?? 'unreliable') : l.reliability;
      by.set(k, (by.get(k) ?? 0) + 1);
    }
    const parts = [...by].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`);
    lines.push(`   ${unit.padEnd(5)} ${String(ls.length).padStart(5)} — ${parts.join(' · ') || 'none'}`);
  }

  // why a piece good's listing has no price: read back off the row,
  // in the order the rules ask (a per-SCU price can never be a piece
  // price; a lot needs its count; what is left fell outside the band)
  const causes = new Map<string, number>();
  for (const l of listings) {
    if ((l.native_unit ?? 'scu') !== 'piece' || l.reason !== 'unpriceable') continue;
    const u = (l.unit ?? '').toLowerCase();
    const cause =
      u === 'scu' || u === 'cscu' || l.per_scu_explicit
        ? 'priced per SCU'
        : LOT_UNITS.has(u) && l.qty_pieces == null
          ? 'lot without a count'
          : 'outside the band';
    causes.set(cause, (causes.get(cause) ?? 0) + 1);
  }
  if (causes.size > 0) {
    const parts = [...causes].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`);
    lines.push(`   piece, unpriceable — ${parts.join(' · ')}`);
  }

  lines.push('== estimates');
  const count = (rows: Array<{ unit: string }>, u: string): number => rows.filter((r) => r.unit === u).length;
  lines.push(
    `   now ${before.length} (per piece ${count(before, 'piece')}) → ${after.length} ` +
      `(per SCU ${count(after, 'scu')}, per piece ${count(after, 'piece')}) · tier bids ${input.tierBids}`,
  );

  lines.push('== piece goods (sell), cells now → after; q:price per piece, ! = thin');
  const pieceUuids = [...new Set(after.filter((e) => e.unit === 'piece').map((e) => e.commodity_uuid))].sort(
    (a, b) => name(a).localeCompare(name(b)),
  );
  for (const uuid of pieceUuids) {
    const cells = after
      .filter((e) => e.commodity_uuid === uuid && e.operation === 'sell')
      .sort((a, b) => a.quality - b.quality);
    const was = before.filter((e) => e.commodity_uuid === uuid && e.operation === 'sell').length;
    const shown = cells
      .map((e) => `q${e.quality}:${auec(e.unit_price)}${e.unreliable ? '!' : ''}`)
      .join('  ');
    lines.push(`   ${name(uuid)} — ${was} → ${cells.length}`);
    if (shown) lines.push(`      ${shown}`);
  }
  if (pieceUuids.length === 0) lines.push('   none');

  lines.push(`== SCU goods: estimates that moved by more than ${MOVED_SHARE * 100} %, appeared or went`);
  const beforeByKey = new Map(before.map((e) => [key(e), e]));
  const afterByKey = new Map(after.map((e) => [key(e), e]));
  const moved: Array<{ label: string; share: number }> = [];
  let appeared = 0;
  let gone = 0;
  for (const e of after) {
    if (unitOf(e.commodity_uuid) !== 'scu') continue;
    const b = beforeByKey.get(key(e));
    if (!b) { appeared += 1; continue; }
    const share = b.unit_price > 0 ? (e.unit_price - b.unit_price) / b.unit_price : 0;
    if (Math.abs(share) > MOVED_SHARE) {
      moved.push({
        label: `${name(e.commodity_uuid)} q${e.quality} ${e.operation}: ${auec(b.unit_price)} → ${auec(e.unit_price)} (${share > 0 ? '+' : ''}${Math.round(share * 100)} %)`,
        share,
      });
    }
  }
  for (const b of before) {
    if (unitOf(b.commodity_uuid) === 'scu' && !afterByKey.has(key(b))) gone += 1;
  }
  lines.push(`   moved ${moved.length} · appeared ${appeared} · went ${gone}`);
  moved.sort((a, b) => Math.abs(b.share) - Math.abs(a.share));
  for (const m of moved.slice(0, MAX_LINES)) lines.push(`   ${m.label}`);
  if (moved.length > MAX_LINES) lines.push(`   … and ${moved.length - MAX_LINES} more`);

  return lines.join('\n');
}
