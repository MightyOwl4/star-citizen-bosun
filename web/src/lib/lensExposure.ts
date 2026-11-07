/**
 * Lens exposure (021, pure): a lens is a pure outbound filter over the
 * player's FREE stock (holdings minus wishlist reservations — the
 * wishlist always claims first). Lenses never interact: each is an
 * independent window onto the same shelf, so "why is this visible"
 * is always answerable by reading ONE lens's rules top to bottom.
 *
 * Model (chain semantics since 00064): `keep` (reserve) rules always
 * run first — each withholds matching stock best-quality-first
 * within its window, up to its quantity (uncapped = everything it
 * matches). One exception: a keep sitting BELOW a `final` (break)
 * rule that matches the stock never touches it — break gates
 * everything under it, queue-jumpers included, or a keep three rows
 * down would quietly hollow out "expose and stop here". Then the chain: expose/hide/cap rules apply IN ORDER and
 * each matching rule transforms the row's running state — expose
 * moves private stock out (best quality first, up to the rule's own
 * budget), hide pulls exposed stock back, cap trims the matching
 * exposed total down to its ceiling (best quality kept). The chain
 * runs to the END; what stands when it finishes is what the lens
 * exposes. A rule flagged `final` breaks the chain for the stock it
 * matched — the targeted early decision, and no deeper rule-engine
 * machinery than that. A row nothing touches stays private: a new
 * lens exposes NOTHING until an expose rule opens it. Every touch is
 * recorded in `trace` — the preview's per-cell decision chain.
 */
import { craftingFamilyFor, isShopRefined, rawForMap } from '@/lib/materialFamily';
import { tierIndexFor } from '@/lib/quality';
import { round3 } from '@/lib/quantity';
import { SHOP_QUALITY } from '@/lib/specialTiers';
import type { WtsRow } from '@/lib/wts';
import type { MaterialRow } from '@/types/crafting';
import type { HoldingRow } from '@/types/materials';

export interface LensRuleSpec {
  kind: 'include' | 'exclude' | 'reserve' | 'cap';
  /** material-or-item SET; null or empty = everything (unless a
   * category is set — the two subject shapes are mutually exclusive) */
  subjectUuids: string[] | null;
  /** crafting family ('mineral' = refined ship-mining shelf, 'hand' =
   * harvestables), the same craftingFamilyFor split every shelf view
   * uses — NOT a raw `materials.category` token, which cuts across
   * both shelves ('Mineral' holds Corundum AND the gems). Resolved at
   * evaluation time via categoryBySubject, so a category rule follows
   * the current game version's catalog */
  subjectCategory: string | null;
  qualityMin: number | null;
  qualityMax: number | null;
  /** include: exposure budget · reserve: withheld qty · cap: output
   * ceiling · null = uncapped (a cap rule without one is a no-op) */
  maxQuantity: number | null;
  /** include only: invert the quantity — expose everything matched
   * EXCEPT maxQuantity, which is withheld (best first, protected from
   * every later rule, exactly as a reserve's take) */
  allBut?: boolean;
  /** 'each': the quantity applies per canonical subject independently;
   * 'total' (default): one pool across the whole match */
  quantityScope?: 'total' | 'each';
  /** chain rules only: break — stop evaluating further rules for
   * stock this rule matches */
  final?: boolean;
}

export interface FreeStockRow {
  holdingId: number;
  /** the holding's natural subject: material_uuid ?? item_uuid */
  subjectUuid: string;
  quality: number | null;
  quantity: number;
  unit: 'scu' | 'count';
}

export interface ExposureLine {
  subjectUuid: string;
  quality: number | null;
  quantity: number;
  unit: 'scu' | 'count';
}

export interface LensTraceStep {
  /** index into the lens's rule list; null = the implicit tail */
  ruleIndex: number | null;
  kind: LensRuleSpec['kind'] | 'rest';
  /** 'skipped': an all-but quantity over a unit-mixed match — the rule
   * no-ops rather than add SCU to pieces (the editor prevents this
   * state; the guard catches rows that drift into mixing later) */
  action: 'withheld' | 'exposed' | 'hidden' | 'trimmed' | 'private' | 'skipped';
  quantity: number;
  /** the rule broke the chain here — nothing below touched this row */
  broke?: boolean;
}

/** one free-stock row's walk through the lens */
export interface LensRowTrace {
  row: FreeStockRow;
  steps: LensTraceStep[];
}

export interface LensExposure {
  /** what the lens shows, aggregated across locations */
  exposed: ExposureLine[];
  /** what its keep rules held back (for the preview) */
  withheld: ExposureLine[];
  /** the decision chain per stock row — the preview's debug view */
  trace: LensRowTrace[];
  /** per-row NOT-exposed remainder (private rest + this lens's own
   * keeps): what a NEXT org attachment may draw on in 022's exclusive
   * drain. Reserved stock is in here because a keep is per-lens (021),
   * not a global lock. Lenses themselves still never interact; this is
   * output, not input. */
  remaining: FreeStockRow[];
}

/** Holdings → free stock: wishlist reservations come off first, rows
 * with nothing left drop out. Locations survive into nothing — a
 * lens aggregates them away by design (privacy + row count). */
export function freeStock(
  holdings: HoldingRow[],
  reserved: Map<number, number>,
): FreeStockRow[] {
  return holdings.flatMap((h) => {
    const left = round3(Number(h.quantity) - (reserved.get(h.id) ?? 0));
    if (left <= 0) return [];
    return [
      {
        holdingId: h.id,
        subjectUuid: h.material_uuid ?? h.item_uuid!,
        quality: h.quality,
        quantity: left,
        unit: h.unit,
      },
    ];
  });
}

/**
 * A MATERIALS lens (00063 kinds) sees only the crafting shelf — the
 * same gates the Materials tab applies: crafting-family materials
 * (gem items ride in via the item↔commodity bridge), minus q0 shop
 * stock of shop-refined metals (that's Commodities' row, 023b).
 * Crafted items, plain commodities and everything else never reach a
 * materials lens's rules — other shelves get their own lens kinds.
 */
export function materialsLensStock(
  stock: FreeStockRow[],
  materials: MaterialRow[],
  itemCommodity: Map<string, string>,
): FreeStockRow[] {
  const rawFor = rawForMap(materials);
  const byUuid = new Map(materials.map((m) => [m.uuid, m]));
  // holdings.unit is a KIND marker (the 00006 check pins material rows
  // to 'scu'), but gem materials are piece-counted in play — exposure
  // lines carry the catalog's counting semantics instead, so pool
  // rosters and pledge matching see pieces as pieces
  const gems = new Set(itemCommodity.values());
  return stock.flatMap((row) => {
    const material = byUuid.get(itemCommodity.get(row.subjectUuid) ?? row.subjectUuid);
    if (!material || craftingFamilyFor(material, rawFor) === null) return [];
    if (row.quality === SHOP_QUALITY && isShopRefined(material, rawFor)) return [];
    const unit = gems.has(material.uuid) ? ('count' as const) : row.unit;
    return [unit === row.unit ? row : { ...row, unit }];
  });
}

/** canonical subject uuid → crafting family ('mineral' | 'hand'), for
 * category rules — one construction shared by every lensExposure
 * caller. Built on craftingFamilyFor, the same classifier behind the
 * Materials shelves, because raw category tokens misclassify: 'Ore'
 * is unrefined ore (never in traded stock) and 'Mineral' straddles
 * refined minerals and gems. */
export function categoryMap(materials: MaterialRow[]): Map<string, string> {
  const rawFor = rawForMap(materials);
  const map = new Map<string, string>();
  for (const m of materials) {
    const family = craftingFamilyFor(m, rawFor);
    if (family !== null) map.set(m.uuid, family);
  }
  return map;
}

/** a windowed rule never matches unspecified quality; an open rule
 * matches everything (the MaterialsPage filter convention) */
function inWindow(r: LensRuleSpec, quality: number | null): boolean {
  if (r.qualityMin === null && r.qualityMax === null) return true;
  if (quality === null) return false;
  if (r.qualityMin !== null && quality < r.qualityMin) return false;
  if (r.qualityMax !== null && quality > r.qualityMax) return false;
  return true;
}

/**
 * One lens, one answer. `itemCommodity` (gem item uuid → commodity
 * material uuid) bridges the two spellings a subject can wear — a
 * rule naming the commodity matches gem-item holdings and vice versa,
 * the same join aggregateCraftingMaterials makes.
 */
export function lensExposure(
  /** the lens's rules in position order (top to bottom, as read) */
  rules: LensRuleSpec[],
  stock: FreeStockRow[],
  itemCommodity: Map<string, string>,
  /** canonical subject uuid → crafting family, built from the
   * current version's catalog (categoryMap); category rules match
   * nothing without it, so every caller with category rules in reach
   * must pass it */
  categoryBySubject: Map<string, string> = new Map(),
): LensExposure {
  const canon = (u: string) => itemCommodity.get(u) ?? u;
  // per-rule canonical subject sets, built once
  const subjectSets = rules.map((r) =>
    r.subjectUuids && r.subjectUuids.length > 0 ? new Set(r.subjectUuids.map(canon)) : null,
  );
  const matchesSubject = (ri: number, r: LensRuleSpec, row: FreeStockRow) => {
    if (r.subjectCategory !== null) {
      return categoryBySubject.get(canon(row.subjectUuid)) === r.subjectCategory;
    }
    const set = subjectSets[ri];
    return set === null || set.has(canon(row.subjectUuid));
  };
  const matches = (ri: number, r: LensRuleSpec, row: FreeStockRow) =>
    matchesSubject(ri, r, row) && inWindow(r, row.quality);

  // deterministic working order: subject, best quality first (nulls
  // last), then holding id — budgets and ceilings drain in this order
  const rows = stock
    .map((s) => ({
      ...s,
      /** still private (and free to expose) */
      left: s.quantity,
      /** currently exposed by the chain so far */
      out: 0,
      /** a final rule matched — the chain is done with this row */
      done: false,
      steps: [] as LensTraceStep[],
    }))
    .sort(
      (a, b) =>
        canon(a.subjectUuid).localeCompare(canon(b.subjectUuid)) ||
        (b.quality ?? -1) - (a.quality ?? -1) ||
        a.holdingId - b.holdingId,
    );

  // where the chain breaks per row (first matching final chain rule,
  // document order) — precomputed because keeps jump the queue, yet a
  // keep BELOW a break must leave that stock alone. Matching is pure
  // (subject + window), so this equals what the chain walk decides.
  const breakIdx = new Map<number, number>();
  for (const row of rows) {
    const b = rules.findIndex(
      (r, ri) => r.kind !== 'reserve' && r.final === true && matches(ri, r, row),
    );
    breakIdx.set(row.holdingId, b === -1 ? Infinity : b);
  }

  // keeps first, in their own document order — but never past a break.
  // scope 'each': the wanted quantity resets at every canonical-subject
  // boundary (rows are sorted subject-first), one counter per material.
  rules.forEach((r, ri) => {
    if (r.kind !== 'reserve') return;
    const each = r.quantityScope === 'each';
    let want = r.maxQuantity ?? Infinity;
    let curSubject: string | null = null;
    for (const row of rows) {
      if (each) {
        const cs = canon(row.subjectUuid);
        if (cs !== curSubject) {
          curSubject = cs;
          want = r.maxQuantity ?? Infinity;
        }
      } else if (want <= 0) break;
      if (want <= 0) continue;
      if (ri > breakIdx.get(row.holdingId)!) continue;
      if (row.left <= 0 || !matches(ri, r, row)) continue;
      const take = Math.min(row.left, want);
      row.left = round3(row.left - take);
      want -= take;
      row.steps.push({ ruleIndex: ri, kind: 'reserve', action: 'withheld', quantity: round3(take) });
    }
  });

  // the chain: every expose/hide/cap applies in order, transforming
  // the running state; the LAST standing state is the exposure
  rules.forEach((r, ri) => {
    if (r.kind === 'reserve') return;

    // all-but include: a rule-local reserve at this chain position —
    // withhold maxQuantity (best first, same protection as a keep:
    // subtracted from `left`, unreachable below), expose the rest.
    // Both steps carry this rule's index so the preview reads one
    // decision. scope 'each' runs one counter per canonical subject.
    if (r.kind === 'include' && r.allBut) {
      const matched = rows.filter((row) => !row.done && row.left > 0 && matches(ri, r, row));
      if (r.quantityScope !== 'each' && r.maxQuantity !== null) {
        // total-scope quantity over mixed units would add SCU to
        // pieces — no-op with a marker instead (editor prevents this;
        // the guard catches catalogs that drift into mixing later).
        // An EMPTY quantity has nothing to pool: "all but nothing"
        // degenerates to a plain expose and must behave like one
        const units = new Set(matched.map((row) => row.unit));
        if (units.size > 1) {
          for (const row of matched) {
            row.steps.push({ ruleIndex: ri, kind: 'include', action: 'skipped', quantity: 0 });
          }
          return;
        }
      }
      const each = r.quantityScope === 'each';
      let hold = r.maxQuantity ?? 0;
      let curSubject: string | null = null;
      for (const row of matched) {
        if (each) {
          const cs = canon(row.subjectUuid);
          if (cs !== curSubject) {
            curSubject = cs;
            hold = r.maxQuantity ?? 0;
          }
        }
        const keep = Math.min(row.left, hold);
        if (keep > 0) {
          row.left = round3(row.left - keep);
          hold = round3(hold - keep);
          row.steps.push({ ruleIndex: ri, kind: 'include', action: 'withheld', quantity: round3(keep) });
        }
        if (row.left > 0) {
          const take = row.left;
          row.left = 0;
          row.out = round3(row.out + take);
          row.steps.push({ ruleIndex: ri, kind: 'include', action: 'exposed', quantity: round3(take) });
        }
        if (r.final) {
          row.done = true;
          row.steps[row.steps.length - 1].broke = true;
        }
      }
      return;
    }

    let budget = r.maxQuantity ?? Infinity;
    for (const row of rows) {
      if (row.done || !matches(ri, r, row)) continue;
      if (r.kind === 'include') {
        const take = Math.min(row.left, budget);
        row.left = round3(row.left - take);
        row.out = round3(row.out + take);
        budget -= take;
        row.steps.push({ ruleIndex: ri, kind: 'include', action: 'exposed', quantity: round3(take) });
      } else if (r.kind === 'exclude') {
        const back = row.out;
        row.out = 0;
        row.left = round3(row.left + back);
        row.steps.push({ ruleIndex: ri, kind: 'exclude', action: 'hidden', quantity: round3(back) });
      } else {
        // cap: the matching exposed total may not exceed the ceiling —
        // best quality survives (row order), the excess back to private
        if (r.maxQuantity === null) continue; // uncapped cap = no-op
        const keep = Math.min(row.out, budget);
        const trim = round3(row.out - keep);
        budget = round3(budget - keep);
        if (trim > 0) {
          row.out = round3(keep);
          row.left = round3(row.left + trim);
        }
        row.steps.push({ ruleIndex: ri, kind: 'cap', action: 'trimmed', quantity: trim });
      }
      if (r.final) {
        row.done = true;
        row.steps[row.steps.length - 1].broke = true;
      }
    }
  });

  const withheldLines = new Map<string, ExposureLine>();
  const exposedLines = new Map<string, ExposureLine>();
  const add = (into: Map<string, ExposureLine>, row: FreeStockRow, qty: number) => {
    if (qty <= 0) return;
    const key = `${row.subjectUuid}:${row.quality ?? 'x'}:${row.unit}`;
    const line = into.get(key) ?? {
      subjectUuid: row.subjectUuid,
      quality: row.quality,
      quantity: 0,
      unit: row.unit,
    };
    line.quantity += qty;
    into.set(key, line);
  };

  const trace: LensRowTrace[] = [];
  const remaining: FreeStockRow[] = [];
  for (const row of rows) {
    const { left, out, done: _d, steps, ...bare } = row;
    add(exposedLines, bare, out);
    for (const s of steps) if (s.action === 'withheld') add(withheldLines, bare, s.quantity);
    if (left > 0) {
      steps.push({ ruleIndex: null, kind: 'rest', action: 'private', quantity: round3(left) });
    }
    // reserve pulled its take out of `left` up front — add it back for
    // the drain's view of what this lens did NOT expose
    const kept = steps.reduce((a, s) => (s.action === 'withheld' ? a + s.quantity : a), 0);
    const rest = round3(left + kept);
    if (rest > 0) remaining.push({ ...bare, quantity: rest });
    trace.push({ row: bare, steps });
  }

  const finish = (m: Map<string, ExposureLine>): ExposureLine[] =>
    [...m.values()]
      .map((l) => ({ ...l, quantity: round3(l.quantity) }))
      .filter((l) => l.quantity > 0);
  return { exposed: finish(exposedLines), withheld: finish(withheldLines), trace, remaining };
}

/** exposure lines → the WTS composer's rows (lens-scoped sell post);
 * unspecified-quality lines stay out, as buildWtsText demands */
export function exposureToWtsRows(
  lines: ExposureLine[],
  nameOf: (uuid: string) => string,
): WtsRow[] {
  type Cell = { quantity: number; qualityValue: number | null };
  const rows = new Map<string, { name: string; unit: 'scu' | 'count'; perTier: Array<Cell | null> }>();
  for (const l of lines) {
    if (l.quality === null) continue;
    const idx = tierIndexFor(l.quality);
    if (idx === -1) continue;
    const row = rows.get(l.subjectUuid) ?? {
      name: nameOf(l.subjectUuid),
      unit: l.unit,
      perTier: Array.from({ length: 8 }, (): Cell | null => null),
    };
    const cell = row.perTier[idx] ?? { quantity: 0, qualityValue: l.quality };
    cell.quantity += l.quantity;
    row.perTier[idx] = cell;
    rows.set(l.subjectUuid, row);
  }
  return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name));
}
