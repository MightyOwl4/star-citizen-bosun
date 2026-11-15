/**
 * Discord WTS text (pure): the trade table's visible stock rendered
 * as a paste-ready sell post — one line per material, qualities best
 * first. Reserved amounts never advertise (the wishlist has spoken
 * for them) and unspecified-quality stock is unlistable.
 */
import { displayMaterialName } from '@/lib/elementCodes';
import { freeOf } from '@/lib/freeOf';
import { round3 } from '@/lib/quantity';

export interface WtsCell {
  quantity: number;
  qualityValue: number | null;
  reserved?: number;
  /** 043: stock pinned in a box a lock holds — not free, so never advertised */
  bound?: number;
}

export interface WtsRow {
  /** raw material name — display normalization happens here */
  name: string;
  unit: 'scu' | 'count';
  /** indexed by tier 0–7 */
  perTier: ReadonlyArray<WtsCell | null>;
}

export function buildWtsText(rows: WtsRow[], opts: { bold: boolean }): string {
  const lines: string[] = [];
  for (const r of rows) {
    const parts: string[] = [];
    for (let t = 7; t >= 0; t--) {
      const c = r.perTier[t];
      if (!c || c.qualityValue === null) continue;
      const free = round3(freeOf(c.quantity, c.reserved ?? 0).free - (c.bound ?? 0));
      if (free <= 0) continue;
      const q = opts.bold ? `**q${c.qualityValue}**` : `q${c.qualityValue}`;
      parts.push(`${q}/${free}${r.unit === 'scu' ? 'scu' : 'pcs'}`);
    }
    if (parts.length > 0) {
      lines.push(`${displayMaterialName(r.name)} - ${parts.join('; ')}`);
    }
  }
  return lines.length > 0 ? `WTS\n${lines.join('\n')}` : '';
}
