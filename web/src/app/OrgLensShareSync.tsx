/**
 * The org-lens live-link reconciler (022, 00072): LensShareSync's org
 * twin. Live org links are computed from the CONTRIBUTIONS POOL, so
 * any owner's awake client keeps them fresh — all owners compute from
 * the same pool and last-writer-wins converges. Same discipline as
 * every reconciler here: no polling, field-by-field compare at round3
 * (0.8.2), debounced delta pushes, rests at the fixed point. Draft
 * orgs are skipped — shared_lens() serves {draft:true} for them and a
 * payload write would be wasted motion.
 */
import { useEffect, useMemo } from 'react';
import { useGameVersion } from '@/app/gameVersion';
import { useCurrentBuild } from '@/lib/currentBuild';
import { useBlueprints, useItems, useMaterials } from '@/lib/api/crafting';
import { toRuleSpecs } from '@/lib/api/lenses';
import { rowsPayload, samePayload, type SharedLensPayload } from '@/lib/api/lensShare';
import {
  contributionsOfShelf,
  contributorCount,
  useMyOrgs,
  useOrgContributions,
  useOrgLenses,
  useOrgLensShares,
  useOrgMembers,
  useUpdateOrgLensShare,
} from '@/lib/api/orgs';
import { categoryMap, lensExposure } from '@/lib/lensExposure';
import { contributionsToStock, orgStashPayload } from '@/lib/orgLensStock';
import { itemCategoryMap } from '@/lib/stashLens';

export function OrgLensShareSync() {
  const { data: memberships } = useMyOrgs();
  const owned = (memberships ?? []).filter((m) => m.role === 'owner');
  if (owned.length === 0) return null;
  return (
    <>
      {owned.map((m) => (
        <OrgSync key={m.org_id} orgId={m.org_id} />
      ))}
    </>
  );
}

function OrgSync({ orgId }: { orgId: number }) {
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const currentBuild = useCurrentBuild(version?.build);
  const { data: lensData } = useOrgLenses(orgId);
  const lenses = lensData?.lenses ?? [];
  const { data: shares = [] } = useOrgLensShares(orgId, lenses.map((l) => l.id));
  const { data: members = [] } = useOrgMembers(orgId);
  const { data: contributions = [] } = useOrgContributions(orgId);
  const { data: items } = useItems(versionId);
  const { data: materials } = useMaterials(versionId);
  // 050: only an org with a stash lens needs the blueprints (they
  // refine an item's type for the category match)
  const anyStash = lenses.some((l) => l.kind === 'items');
  const { data: blueprints } = useBlueprints(anyStash ? versionId : null);
  const update = useUpdateOrgLensShare(orgId);

  // memoised on the query result: a fresh array every render would
  // re-arm the effect below on ANY re-render — including the one a
  // failed PATCH causes — and the loop would never rest (038 H3)
  const live = useMemo(() => shares.filter((s) => s.live && s.consumed_at === null), [shares]);
  const isDraft = contributorCount(members) < 2;

  const drifted = useMemo<Array<{ id: number; payload: SharedLensPayload }> | null>(() => {
    if (!lensData || !items || !materials || live.length === 0 || isDraft) return null;
    const itemCommodity = new Map(
      items.filter((i) => i.commodity_uuid !== null).map((i) => [i.uuid, i.commodity_uuid!]),
    );
    const stock = contributionsToStock(contributionsOfShelf(contributions, 'materials'));
    const gear = contributionsOfShelf(contributions, 'items');
    const kindOf = new Map(lensData.lenses.map((l) => [l.id, l.kind]));
    return live.flatMap((s) => {
      const specs = toRuleSpecs(lensData.rules, s.lens_id);
      const kind = kindOf.get(s.lens_id);
      let payload: SharedLensPayload;
      if (kind === 'items') {
        // the item types are not in yet: leave the link as it is
        if (!blueprints) return [];
        payload = orgStashPayload(
          lensExposure(specs, contributionsToStock(gear), new Map(), itemCategoryMap(items, blueprints)).exposed,
          gear,
        );
      } else if (kind === 'materials') {
        payload = rowsPayload(lensExposure(specs, stock, itemCommodity, categoryMap(materials)).exposed);
      } else {
        // a shelf this build does not know
        return [];
      }
      // field-by-field, never JSON.stringify (0.8.2)
      const sameRows = samePayload(payload, (s.payload ?? null) as SharedLensPayload | null);
      const samePatch = (s.recorded_build ?? '') === (currentBuild || '');
      return sameRows && samePatch ? [] : [{ id: s.id, payload }];
    });
  }, [lensData, items, materials, blueprints, live, contributions, isDraft, currentBuild]);

  useEffect(() => {
    // a rejected PATCH (a CHECK on the payload, a lapsed session) must
    // not be retried on a timer: the same inputs produce the same
    // rejection. The next real change (a refetch of pool or shares)
    // yields a new `drifted` and re-arms the effect by itself.
    if (!drifted || drifted.length === 0 || update.isPending || update.isError) return;
    const timer = window.setTimeout(() => {
      for (const d of drifted) {
        update.mutate({
          id: d.id,
          patch: {
            payload: d.payload,
            snapshot_at: new Date().toISOString(),
            game_version_id: versionId,
            recorded_build: currentBuild || null,
          },
        });
      }
    }, 1500);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drifted, versionId, currentBuild]);

  return null;
}
