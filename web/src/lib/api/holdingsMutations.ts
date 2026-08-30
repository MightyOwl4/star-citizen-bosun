/**
 * THE holdings-change seam (adopt-now #2, docs/lenses-orgs-feasibility.md):
 * every mutation that changes stock reports here instead of
 * invalidating the holdings key inline, so cross-cutting consumers —
 * the future lens-contribution reconciler — attach ONCE, not in ten
 * onSuccess handlers.
 */
import type { QueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/query';

export function holdingsChanged(qc: QueryClient, userId: string): void {
  void qc.invalidateQueries({ queryKey: queryKeys.materials.holdings(userId) });
  // every stock change is a history row (031)
  void qc.invalidateQueries({ queryKey: queryKeys.history(userId) });
}
