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
import { mergeBoxes, removeBoxes, sumBoxes, toSpec, type BoxSpec } from '@/lib/boxes';
import { freeOf, freeOfHolding, splitBoxes, type BoxRowsByHolding } from '@/lib/freeOf';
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
   * EXCEPT maxQuantity PER MATERIAL, withheld best-first and protected
   * from every later rule, exactly as a reserve's take. The lock never
   * crosses lanes, so quantityScope is ignored for all-but */
  allBut?: boolean;
  /** reserve only: 'each' resets the quantity per canonical subject;
   * 'total' (default) drains one pool across the whole match */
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
  /** FREE stock: what may leave after the claims ladder (043: by box
   * when `boxes` is set, continuous otherwise) */
  quantity: number;
  unit: 'scu' | 'count';
  /** 043, boxed rows only — the holding's quantity (= sum of `boxes`) */
  held?: number;
  /** 043, boxed rows only — the claims ladder's exact lock */
  locked?: number;
  /** 043 — ALL the holding's boxes, present only when known and not
   * stale; the engine then moves whole boxes */
  boxes?: BoxSpec[];
  /** 043 v2 — this row is the undescribed remainder of a partial
   * holding (its boxes ride a sibling row): by quantity, never a box */
  undescribed?: true;
  /** 050 — a category the ROW carries beside its subject's catalog
   * one (the Stash: pieces a stored kit lists). A category rule naming
   * it matches the row; a tagged row sorts after its untagged peers, so
   * a budget spends loose stock first */
  tag?: string;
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
  /** 'bound' (043): stock pinned in a box a lock holds — neither
   * claimed nor exposable, this lens's view */
  /** 'met': a keep that matches this row but took nothing from it —
   * what it wanted was already kept from another row (a better
   * quality, or the same stock at another place). Quantity 0. */
  action: 'withheld' | 'exposed' | 'hidden' | 'trimmed' | 'private' | 'bound' | 'met';
  quantity: number;
  /** the rule broke the chain here — nothing below touched this row */
  broke?: boolean;
}

/** one free-stock row's walk through the lens */
export interface LensRowTrace {
  row: FreeStockRow;
  steps: LensTraceStep[];
  /** 043: set for a row the engine moved by box */
  boxes?: {
    /** the holding's quantity, the ladder's lock and this lens's bound */
    held: number;
    locked: number;
    bound: number;
    /** the boxes this lens exposes */
    exposed: BoxSpec[];
    /** every box that may leave under the locks (exposed or still private) */
    free: BoxSpec[];
  };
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
 * lens aggregates them away by design (privacy + row count). A
 * partial holding (043 v2) becomes two rows: its boxes, moved whole,
 * and its undescribed remainder, moved by quantity. */
export function freeStock(
  holdings: HoldingRow[],
  reserved: Map<number, number>,
  /** 043: box rows per holding — a known, non-stale description makes
   * the row's free stock whole boxes and lets the engine move them */
  boxes?: BoxRowsByHolding,
): FreeStockRow[] {
  return holdings.flatMap((h) => {
    const split = freeOfHolding(h, reserved, boxes);
    if (split.free <= 0) return [];
    const base = {
      holdingId: h.id,
      subjectUuid: h.material_uuid ?? h.item_uuid!,
      quality: h.quality,
      unit: h.unit,
    };
    if (!split.byBox) return [{ ...base, quantity: split.free }];
    const specs = boxes!.get(h.id)!.map(toSpec);
    const out: FreeStockRow[] = [];
    const restFree = split.undescribedFree ?? 0;
    const boxedFree = round3(split.free - restFree);
    if (boxedFree > 0) {
      out.push({
        ...base,
        quantity: boxedFree,
        held: round3(Number(h.quantity) - (split.undescribed ?? 0)),
        locked: round3(Math.min(split.locked, sumBoxes(specs))),
        boxes: specs,
      });
    }
    if (restFree > 0) out.push({ ...base, quantity: restFree, undescribed: true });
    return out;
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
      if (row.tag !== undefined && row.tag === r.subjectCategory) return true;
      // equal, or sitting under it: `item:Armor` takes `item:Armor/Helmet`
      // (050). Material families carry no '/', so they match by equality
      // exactly as before.
      const cat = categoryBySubject.get(canon(row.subjectUuid));
      return cat !== undefined && (cat === r.subjectCategory || cat.startsWith(`${r.subjectCategory}/`));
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
      // 043 box bookkeeping (boxed rows only): what this lens kept so
      // far, the boxes not exposed, the boxes exposed, and of the pool
      // the boxes that may still leave under locked + kept
      kept: 0,
      pool: s.boxes ? [...s.boxes] : undefined,
      outBoxes: s.boxes ? ([] as BoxSpec[]) : undefined,
      exposable: s.boxes ? [...s.boxes] : undefined,
    }))
    .sort(
      (a, b) =>
        canon(a.subjectUuid).localeCompare(canon(b.subjectUuid)) ||
        (b.quality ?? -1) - (a.quality ?? -1) ||
        Number(a.tag !== undefined) - Number(b.tag !== undefined) ||
        a.holdingId - b.holdingId,
    );

  type Row = (typeof rows)[number];
  const boxed = (row: Row): boolean => row.pool !== undefined;
  // exact stock nobody has spoken for: not the ladder, not this lens's
  // keeps, not already exposed — what a keep may still take (a keep may
  // eat into bound: the box question is asked of the SUM, rule 1)
  const unclaimed = (row: Row): number =>
    boxed(row) ? Math.max(0, round3(row.held! - row.locked! - row.kept - row.out)) : row.left;
  // a boxed row's exposable stock, recomputed from its pool: the boxes
  // that may leave while locked + kept stays behind
  const settle = (row: Row): void => {
    if (!boxed(row)) return;
    const stay = round3(row.locked! + row.kept);
    row.exposable = splitBoxes(row.pool!, stay).leaving;
    row.left = sumBoxes(row.exposable);
  };
  // move whole boxes out of a boxed row's exposable set, at most `budget`
  const exposeBoxes = (row: Row, budget: number): number => {
    const take =
      budget >= row.left
        ? row.exposable!
        : splitBoxes(row.exposable!, round3(row.left - budget)).leaving;
    const qty = sumBoxes(take);
    if (qty > 0) {
      row.pool = removeBoxes(row.pool!, take);
      row.outBoxes = mergeBoxes(row.outBoxes!, take);
      row.out = round3(row.out + qty);
      settle(row);
    }
    return qty;
  };
  // pull boxes back into the pool so that at most `ceiling` stays exposed
  const trimBoxes = (row: Row, ceiling: number): number => {
    const back =
      ceiling <= 0 ? row.outBoxes! : splitBoxes(row.outBoxes!, round3(row.out - ceiling)).staying;
    const qty = sumBoxes(back);
    if (qty > 0) {
      row.outBoxes = removeBoxes(row.outBoxes!, back);
      row.pool = mergeBoxes(row.pool!, back);
      row.out = round3(row.out - qty);
      settle(row);
    }
    return qty;
  };
  for (const row of rows) settle(row);

  // where the chain breaks per row (first matching final chain rule,
  // document order) — precomputed because keeps jump the queue, yet a
  // keep BELOW a break must leave that stock alone. Matching is pure
  // (subject + window), so this equals what the chain walk decides.
  // keyed by row, not holding: sibling rows of one holding may match
  // different rules (050 tags)
  const breakIdx = new Map<Row, number>();
  for (const row of rows) {
    const b = rules.findIndex(
      (r, ri) => r.kind !== 'reserve' && r.final === true && matches(ri, r, row),
    );
    breakIdx.set(row, b === -1 ? Infinity : b);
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
      }
      if (ri > breakIdx.get(row)!) continue;
      if (unclaimed(row) <= 0 || !matches(ri, r, row)) continue;
      if (want <= 0) {
        // the rule matches, its quantity is already kept elsewhere —
        // said in the trace, so the chain does not read "does not match"
        row.steps.push({ ruleIndex: ri, kind: 'reserve', action: 'met', quantity: 0 });
        continue;
      }
      const take = Math.min(unclaimed(row), want);
      if (boxed(row)) row.kept = round3(row.kept + take);
      else row.left = round3(row.left - take);
      want -= take;
      row.steps.push({ ruleIndex: ri, kind: 'reserve', action: 'withheld', quantity: round3(take) });
    }
  });
  // the keeps are in: a boxed row's exposable boxes follow locked + kept
  for (const row of rows) settle(row);

  // the chain: every expose/hide/cap applies in order, transforming
  // the running state; the LAST standing state is the exposure
  rules.forEach((r, ri) => {
    if (r.kind === 'reserve') return;

    // all-but include: a rule-local reserve at this chain position —
    // withhold maxQuantity (best first, same protection as a keep:
    // subtracted from `left`, unreachable below), expose the rest.
    // Both steps carry this rule's index so the preview reads one
    // decision. The lock never crosses lanes: the quantity applies per
    // canonical subject whatever quantityScope says — a pooled "best
    // 1 SCU across the category" would scatter the withheld slice over
    // every matched material (and could add SCU to pieces; within one
    // material the unit is uniform, so no mixed-unit guard is needed).
    if (r.kind === 'include' && r.allBut) {
      const matched = rows.filter((row) => !row.done && row.left > 0 && matches(ri, r, row));
      let hold = 0;
      let curSubject: string | null = null;
      for (const row of matched) {
        const cs = canon(row.subjectUuid);
        if (cs !== curSubject) {
          curSubject = cs;
          hold = r.maxQuantity ?? 0;
        }
        const keep = Math.min(unclaimed(row), hold);
        if (keep > 0) {
          if (boxed(row)) {
            row.kept = round3(row.kept + keep);
            settle(row);
          } else {
            row.left = round3(row.left - keep);
          }
          hold = round3(hold - keep);
          row.steps.push({ ruleIndex: ri, kind: 'include', action: 'withheld', quantity: round3(keep) });
        }
        if (row.left > 0) {
          let take = row.left;
          if (boxed(row)) {
            take = exposeBoxes(row, Infinity);
          } else {
            row.left = 0;
            row.out = round3(row.out + take);
          }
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
        let take: number;
        if (boxed(row)) {
          // whole boxes that fit under the budget — "expose up to 3 SCU"
          // of 4 SCU boxes lets nothing out, which is the truth
          take = exposeBoxes(row, budget);
        } else {
          take = Math.min(row.left, budget);
          row.left = round3(row.left - take);
          row.out = round3(row.out + take);
        }
        budget -= take;
        row.steps.push({ ruleIndex: ri, kind: 'include', action: 'exposed', quantity: round3(take) });
      } else if (r.kind === 'exclude') {
        const back = row.out;
        if (boxed(row)) {
          trimBoxes(row, 0);
        } else {
          row.out = 0;
          row.left = round3(row.left + back);
        }
        row.steps.push({ ruleIndex: ri, kind: 'exclude', action: 'hidden', quantity: round3(back) });
      } else {
        // cap: the matching exposed total may not exceed the ceiling —
        // best quality survives (row order), the excess back to private
        if (r.maxQuantity === null) continue; // uncapped cap = no-op
        let trim: number;
        if (boxed(row)) {
          // whole boxes: what stays exposed fits under the ceiling
          trim = trimBoxes(row, budget);
          budget = round3(budget - row.out);
        } else {
          const keep = Math.min(row.out, budget);
          trim = round3(row.out - keep);
          budget = round3(budget - keep);
          if (trim > 0) {
            row.out = round3(keep);
            row.left = round3(row.left + trim);
          }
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
    const { left, out, done: _d, steps, kept: _k, pool, outBoxes, exposable, ...bare } = row;
    add(exposedLines, bare, out);
    for (const s of steps) if (s.action === 'withheld') add(withheldLines, bare, s.quantity);
    if (left > 0) {
      steps.push({ ruleIndex: null, kind: 'rest', action: 'private', quantity: round3(left) });
    }
    // reserve pulled its take out of `left` up front — add it back for
    // the drain's view of what this lens did NOT expose
    const kept = steps.reduce((a, s) => (s.action === 'withheld' ? a + s.quantity : a), 0);
    if (pool !== undefined) {
      // boxed (043): what the locks pin beyond their number is bound —
      // this lens's view; the drain's next lens gets the boxes still
      // here with the ladder's lock only (a keep is per lens)
      const bound = Math.max(0, round3(bare.held! - bare.locked! - kept - out - left));
      if (bound > 0) steps.push({ ruleIndex: null, kind: 'rest', action: 'bound', quantity: bound });
      const heldNow = round3(bare.held! - out);
      const restFree = freeOf(heldNow, bare.locked!, pool).free;
      if (restFree > 0) remaining.push({ ...bare, quantity: restFree, held: heldNow, boxes: pool });
      trace.push({
        row: bare,
        steps,
        boxes: {
          held: bare.held!,
          locked: bare.locked!,
          bound,
          exposed: outBoxes!,
          free: mergeBoxes(outBoxes!, exposable!),
        },
      });
      continue;
    }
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

// ---- one chain per line ---------------------------------------------

/** the traces of one subject at one quality, summed over the places
 * that hold it */
export interface PooledTrace {
  key: string;
  quality: number | null;
  unit: 'scu' | 'count';
  /** free stock over all the rows */
  quantity: number;
  /** the holdings summed here — usually one, more when the same
   * quality sits at several places */
  holdingIds: number[];
  /** set when every row was moved by box: the numbers summed, the
   * free boxes merged */
  boxes: { locked: number; bound: number; free: BoxSpec[] } | null;
  /** one step per rule that touched the stock, quantities summed */
  steps: LensTraceStep[];
}

/**
 * A lens, like every other claim on stock, does not care where a
 * thing lies: the same quality at two places is one line to it. The
 * engine walks holdings (boxes are a holding's), so its trace has a
 * row per holding; this sums those rows into the single chain the
 * player reads. Per rule the quantities add up; a keep that took from
 * one row and was 'met' on the other is simply a keep of that much.
 */
export function poolTraces(traces: readonly LensRowTrace[]): PooledTrace[] {
  const by = new Map<string, LensRowTrace[]>();
  for (const t of traces) {
    const key = `${t.row.subjectUuid}|${t.row.quality ?? ''}|${t.row.unit}`;
    by.set(key, [...(by.get(key) ?? []), t]);
  }
  return [...by.entries()].map(([key, rows]) => {
    const steps: LensTraceStep[] = [];
    for (const s of rows.flatMap((r) => r.steps)) {
      // rule steps merge per rule; the implicit tail per action
      const same = steps.find(
        (x) => x.ruleIndex === s.ruleIndex && (s.ruleIndex !== null || x.action === s.action),
      );
      if (!same) {
        steps.push({ ...s });
        continue;
      }
      // 'met' gives way to whatever the rule actually did on another row
      if (same.action === 'met' && s.action !== 'met') same.action = s.action;
      same.quantity = round3(same.quantity + s.quantity);
      if (s.broke) same.broke = true;
    }
    const boxed = rows.every((r) => r.boxes !== undefined);
    return {
      key,
      quality: rows[0].row.quality,
      unit: rows[0].row.unit,
      quantity: round3(rows.reduce((a, r) => a + r.row.quantity, 0)),
      holdingIds: [...new Set(rows.map((r) => r.row.holdingId))],
      boxes: boxed
        ? {
            locked: round3(rows.reduce((a, r) => a + r.boxes!.locked, 0)),
            bound: round3(rows.reduce((a, r) => a + r.boxes!.bound, 0)),
            free: rows.reduce<BoxSpec[]>((a, r) => mergeBoxes(a, r.boxes!.free), []),
          }
        : null,
      steps,
    };
  });
}
