/**
 * What a SAVED lens exposes, whichever shelf it is over (050). The
 * readers that work by lens id — the UEX reconciler, its wanted
 * numbers, the feeds dialog — ask here instead of assuming materials.
 *
 * `ready` matters as much as the answer: an exposure computed before
 * the shelf's inputs arrived is empty, and a reconciler that believed
 * it would push "sold out" to every listing. Never write on `ready:
 * false`.
 */
import { useMemo } from 'react';
import { toRuleSpecs, useLenses, useLensExposure, type LensKind } from '@/lib/api/lenses';
import { useStashLensExposure } from '@/lib/api/stashLens';
import type { LensExposure } from '@/lib/lensExposure';

export interface LensView {
  exposure: LensExposure;
  ready: boolean;
  /** null while the lenses are loading or when the lens is gone */
  kind: LensKind | null;
}

export function useLensView(lensId: number | null, versionId: number | null): LensView {
  const { data } = useLenses();
  const lens = lensId === null ? null : (data?.lenses.find((l) => l.id === lensId) ?? null);
  const isStash = lens?.kind === 'items';
  // a lens that is gone has no rules: it exposes nothing, as before
  const specs = useMemo(
    () => (data && lensId !== null ? toRuleSpecs(data.rules, lensId) : null),
    [data, lensId],
  );
  const materials = useLensExposure(isStash ? null : specs, versionId);
  const stash = useStashLensExposure(isStash ? specs : null, versionId);
  return {
    exposure: isStash ? stash.exposure : materials,
    ready: !!data && lensId !== null && (!isStash || stash.inputs.ready),
    kind: lens?.kind ?? null,
  };
}
