/**
 * The org contribution reconciler (022, 00069) — LensShareSync's
 * sibling and the pattern's second user. The signed-in member's client
 * is the only place org contributions can be computed (the exposure
 * engine is TS by architecture), so it keeps them reconciled: compute
 * the exclusive drain over the attachments in THEIR order, diff
 * field-by-field at round3 against the stored rows, write deltas only.
 * No polling — the same two doorways as the live-share sync (every
 * holdings/wishlist mutation funnels through holdingsChanged(), lens
 * saves and attach/detach invalidate their queries), the refetch
 * lands, the memo recomputes, and only a real difference is pushed.
 * Reconciling an already-reconciled state writes nothing (fixed
 * point), so the loop always rests.
 *
 * 050: a membership may carry a STASH lens too. Its drain runs over
 * the free pieces of the Stash, in the same attachment order, onto
 * the pool's `items` shelf. The two shelves reconcile independently:
 * until the Stash inputs have answered, the `items` rows are neither
 * written nor deleted — an unready shelf is not an empty one.
 */
import { useEffect, useMemo } from 'react';
import { useGameVersion } from '@/app/gameVersion';
import { useItems, useMaterials } from '@/lib/api/crafting';
import { toRuleSpecs, useLenses } from '@/lib/api/lenses';
import { useHoldingBoxes } from '@/lib/api/boxes';
import { useHoldings } from '@/lib/api/materials';
import { useStashLensInputs } from '@/lib/api/stashLens';
import {
  isContributor,
  useMyContributions,
  useMyOrgs,
  useReconcileContributions,
  type MyMembership,
} from '@/lib/api/orgs';
import { useAllReservations } from '@/lib/api/reservations';
import { categoryMap, freeStock, materialsLensStock } from '@/lib/lensExposure';
import {
  diffContributions,
  drainContributions,
  drainStashContributions,
  type ContributionDiff,
} from '@/lib/orgContributions';

export function OrgContributionSync() {
  const { data: memberships } = useMyOrgs();
  const attached = (memberships ?? []).filter(isContributor);
  // cheap gate: a session contributing nowhere mounts none of the
  // heavy queries at all
  if (attached.length === 0) return null;
  return <AttachedSync attachments={attached} />;
}

function AttachedSync({ attachments }: { attachments: MyMembership[] }) {
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const { data: lensData } = useLenses();
  const { data: holdings } = useHoldings();
  const { data: materials } = useMaterials(versionId);
  const { data: items } = useItems(versionId);
  const reserved = useAllReservations(versionId);
  const boxes = useHoldingBoxes().data;
  const { data: stored } = useMyContributions(true);
  const reconcile = useReconcileContributions();
  const anyStash = attachments.some((m) => m.stash_lens_id != null);
  const stash = useStashLensInputs(versionId, anyStash);

  const diff = useMemo<(ContributionDiff & { orgIds: number[] }) | null>(() => {
    if (!lensData || !holdings || !materials || !items || !stored) return null;
    const itemCommodity = new Map(
      items.filter((i) => i.commodity_uuid !== null).map((i) => [i.uuid, i.commodity_uuid!]),
    );
    // free stock = holdings − the full claim ladder (wishlist, then
    // open pledges — useAllReservations) before any lens runs
    const stock = materialsLensStock(freeStock(holdings, reserved, boxes), materials, itemCommodity);
    const ordered = [...attachments].sort((a, b) => a.position - b.position || a.id - b.id);
    const desired = drainContributions(
      ordered
        .filter((m) => m.lens_id != null)
        .map((m) => ({
          memberId: m.id,
          orgId: m.org_id,
          rules: toRuleSpecs(lensData.rules, m.lens_id!),
        })),
      stock,
      itemCommodity,
      categoryMap(materials),
    );
    // the stash shelf joins only once its inputs are in; before that
    // its stored rows are left exactly as they are
    const stashReady = !anyStash || stash.ready;
    if (anyStash && stash.ready) {
      desired.push(
        ...drainStashContributions(
          ordered
            .filter((m) => m.stash_lens_id != null)
            .map((m) => ({
              memberId: m.id,
              orgId: m.org_id,
              rules: toRuleSpecs(lensData.rules, m.stash_lens_id!),
            })),
          stash.stock,
          stash.categories,
          stash.rows,
        ),
      );
    }
    // stored rows for memberships that no longer exist client-side are
    // left to the DB's own levers (cascade/trigger) — the diff only
    // governs rows of CURRENT attachments
    const mine = new Set(attachments.map((m) => m.id));
    const d = diffContributions(
      desired,
      stored.filter((s) => mine.has(s.member_id) && (stashReady || (s.shelf ?? 'materials') !== 'items')),
    );
    const orgIds = [...new Set(attachments.map((m) => m.org_id))];
    return { ...d, orgIds };
  }, [lensData, holdings, materials, items, reserved, stored, attachments, anyStash, stash]);

  useEffect(() => {
    if (!diff || (diff.upserts.length === 0 && diff.deleteIds.length === 0)) return;
    if (reconcile.isPending) return;
    const timer = window.setTimeout(() => {
      reconcile.mutate({ upserts: diff.upserts, deleteIds: diff.deleteIds, orgIds: diff.orgIds });
    }, 1500);
    return () => window.clearTimeout(timer);
    // the mutation's invalidation refetches the stored rows; the next
    // pass diffs to zero and the loop rests
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [diff]);

  return null;
}
