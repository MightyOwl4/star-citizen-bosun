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
import { useItems } from '@/lib/api/crafting';
import { toRuleSpecs } from '@/lib/api/lenses';
import { rowsPayload, type SharedLensPayload } from '@/lib/api/lensShare';
import {
  contributorCount,
  useMyOrgs,
  useOrgContributions,
  useOrgLenses,
  useOrgLensShares,
  useOrgMembers,
  useUpdateOrgLensShare,
} from '@/lib/api/orgs';
import { lensExposure } from '@/lib/lensExposure';
import { contributionsToStock } from '@/lib/orgLensStock';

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
  const update = useUpdateOrgLensShare(orgId);

  const live = shares.filter((s) => s.live && s.consumed_at === null);
  const isDraft = contributorCount(members) < 2;

  const drifted = useMemo<Array<{ id: number; payload: SharedLensPayload }> | null>(() => {
    if (!lensData || !items || live.length === 0 || isDraft) return null;
    const itemCommodity = new Map(
      items.filter((i) => i.commodity_uuid !== null).map((i) => [i.uuid, i.commodity_uuid!]),
    );
    const stock = contributionsToStock(contributions);
    return live.flatMap((s) => {
      const specs = toRuleSpecs(lensData.rules, s.lens_id);
      const payload = rowsPayload(lensExposure(specs, stock, itemCommodity).exposed);
      // field-by-field, never JSON.stringify (0.8.2)
      const stored = s.payload?.rows ?? [];
      const sameRows =
        payload.rows.length === stored.length &&
        payload.rows.every((r, i) => {
          const o = stored[i];
          return (
            r.subject_uuid === o.subject_uuid &&
            r.quality === o.quality &&
            r.quantity === o.quantity &&
            r.unit === o.unit
          );
        });
      const samePatch = (s.recorded_build ?? '') === (currentBuild || '');
      return sameRows && samePatch ? [] : [{ id: s.id, payload }];
    });
  }, [lensData, items, live, contributions, isDraft, currentBuild]);

  useEffect(() => {
    if (!drifted || drifted.length === 0 || update.isPending) return;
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
