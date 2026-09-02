/**
 * Faceted filtering for item tables (Crafting library, later the
 * Catalog): each dropdown offers only the values that can still match
 * given every OTHER active filter. Pick type Armor and the subtype list
 * shrinks to armor pieces; pick subtype Torso first and the type list
 * collapses to just Armor — conflicting selections are unreachable
 * instead of merely discouraged.
 */

/** internal sentinel for a missing / not-applicable value */
export const MISSING = '—';

export interface FacetDef<R> {
  /** URL param + stable identity of the facet */
  key: string;
  /** label of the empty ("all …") option */
  all: string;
  /** value extractor; return MISSING when the row has none */
  get: (r: R) => string;
  /** multi-valued rows (a recipe's materials): overrides `get` — the row
   * matches when the selection is among them, and each becomes an option */
  values?: (r: R) => string[];
  /** option ordering; defaults to localeCompare */
  sort?: (a: string, b: string) => number;
}

const matchesExcept = <R,>(
  row: R,
  defs: Array<FacetDef<R>>,
  values: Record<string, string>,
  skip?: string,
): boolean =>
  defs.every(
    (d) =>
      d.key === skip ||
      !values[d.key] ||
      (d.values ? d.values(row).includes(values[d.key]) : d.get(row) === values[d.key]),
  );

/** Does the row satisfy every active facet? */
export function facetMatches<R>(
  row: R,
  defs: Array<FacetDef<R>>,
  values: Record<string, string>,
): boolean {
  return matchesExcept(row, defs, values);
}

/**
 * Options per facet key. MISSING never becomes an option; the facet's
 * own current value is always included so a stale URL still renders.
 * An empty list means the facet is not applicable under the current
 * selection — callers disable the control.
 */
export function facetOptions<R>(
  rows: R[],
  defs: Array<FacetDef<R>>,
  values: Record<string, string>,
): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const d of defs) {
    const opts = new Set<string>();
    for (const row of rows) {
      if (!matchesExcept(row, defs, values, d.key)) continue;
      for (const v of d.values ? d.values(row) : [d.get(row)]) {
        if (v !== MISSING) opts.add(v);
      }
    }
    if (values[d.key]) opts.add(values[d.key]);
    out.set(d.key, [...opts].sort(d.sort ?? ((a, b) => a.localeCompare(b))));
  }
  return out;
}
