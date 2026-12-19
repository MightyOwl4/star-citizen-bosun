/**
 * Organisations (022): the loose conglomerate. Membership and the org
 * pool are read straight off RLS-scoped tables; every lifecycle move
 * that needs atomicity or a cap check goes through its SECDEF door
 * (00068/00069) — create_org, join_org, set_member_role, attach_lens,
 * detach_lens. Draft status is COMPUTED, never stored: fewer than two
 * contributing members = draft (share links stay dark, 00071).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { LensRuleRow } from '@/lib/api/lenses';
import { fetchAllPages } from '@/lib/api/paging';
import { makeSlug } from '@/lib/api/share';
import type { OrgShelf } from '@/lib/orgContributions';
import { parseSharedStats, type SharedItemStats } from '@/lib/stashLens';
import { queryKeys } from '@/lib/query';
import { currentUserId } from '@/lib/session';
import { supabase } from '@/lib/supabase/client';

export interface OrgRow {
  id: number;
  name: string;
  default_lead_user_id: string | null;
  created_at: string;
  /** optional profile (00070): shown on the org page and the
   * logged-in invitation page */
  description: string | null;
  discord_url: string | null;
  rsi_url: string | null;
}

export interface OrgMemberRow {
  id: number;
  org_id: number;
  user_id: string;
  role: 'owner' | 'member';
  /** attached lens — non-null means CONTRIBUTING member */
  lens_id: number | null;
  /** 050: the attached STASH lens — either one makes a contributor */
  stash_lens_id: number | null;
  /** the member's own org-attachment drain order (exclusivity) */
  position: number;
  joined_at: string;
  /** resolved from the world-readable users table, null if unresolved */
  handle: string | null;
}

/** my membership with its org resolved (the orgs-list read) */
export interface MyMembership extends OrgMemberRow {
  org: OrgRow | null;
}

export interface OrgContributionRow {
  id: number;
  member_id: number;
  org_id: number;
  user_id: string;
  subject_uuid: string;
  quality: number | null;
  quantity: number;
  unit: 'scu' | 'count';
  /** 050: which shelf the row is on; gear rows carry their stats */
  shelf: OrgShelf;
  stats: SharedItemStats | null;
  updated_at: string;
}

export interface OrgInviteRow {
  id: number;
  org_id: number;
  code: string;
  created_at: string;
  expires_at: string;
  max_uses: number;
  uses: number;
}

function unwrap<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  if (result.data === null) throw new Error('empty response');
  return result.data;
}

const MEMBER_COLS = 'id, org_id, user_id, role, lens_id, stash_lens_id, position, joined_at';

type RawMember = Omit<OrgMemberRow, 'handle'>;

/** resolve handles for a member set — users is world-readable, one
 * .in() read covers a whole roster (orgs cap at 100 members) */
async function withHandles(raw: RawMember[]): Promise<OrgMemberRow[]> {
  const ids = [...new Set(raw.map((m) => m.user_id))];
  if (ids.length === 0) return [];
  const { data, error } = await supabase.from('users').select('id, handle').in('id', ids);
  if (error) throw new Error(error.message);
  const handles = new Map((data as { id: string; handle: string }[]).map((u) => [u.id, u.handle]));
  return raw.map((m) => ({ ...m, handle: handles.get(m.user_id) ?? null }));
}

export function useMyOrgs() {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.orgs(userId),
    queryFn: async (): Promise<MyMembership[]> => {
      const mine = await fetchAllPages<RawMember>((from, to) =>
        supabase
          .from('org_members')
          .select(MEMBER_COLS)
          .eq('user_id', userId)
          .order('position')
          .order('id')
          .range(from, to),
      );
      // RLS shows exactly the orgs I'm in — no .in() needed
      const orgs = await fetchAllPages<OrgRow>((from, to) =>
        supabase
          .from('orgs')
          .select('id, name, default_lead_user_id, created_at, description, discord_url, rsi_url')
          .order('id')
          .range(from, to),
      );
      const byId = new Map(orgs.map((o) => [o.id, o]));
      return mine.map((m) => ({ ...m, handle: null, org: byId.get(m.org_id) ?? null }));
    },
  });
}

export function useOrgMembers(orgId: number | null) {
  return useQuery({
    queryKey: queryKeys.org.members(orgId ?? 0),
    enabled: orgId !== null,
    queryFn: async (): Promise<OrgMemberRow[]> =>
      withHandles(
        await fetchAllPages<RawMember>((from, to) =>
          supabase
            .from('org_members')
            .select(MEMBER_COLS)
            .eq('org_id', orgId!)
            .order('joined_at')
            .order('id')
            .range(from, to),
        ),
      ),
  });
}

/** fewer than two contributing members = the org is a DRAFT */
export function contributorCount(members: OrgMemberRow[]): number {
  return members.filter(isContributor).length;
}

/** contributor = a lens attached on EITHER shelf (050) */
export const isContributor = (m: Pick<OrgMemberRow, 'lens_id' | 'stash_lens_id'>): boolean =>
  // loose on purpose: a row cached from before 00098 has no stash column
  m.lens_id != null || m.stash_lens_id != null;

/** one shelf of the pool — every reader names the shelf it means */
export const contributionsOfShelf = (rows: readonly OrgContributionRow[], shelf: OrgShelf): OrgContributionRow[] =>
  rows.filter((r) => (r.shelf ?? 'materials') === shelf);

/** pool rows as read: `stats` is jsonb another member's client wrote,
 * so it is checked here, once, before anything renders or compares it */
const checkedContributions = (rows: OrgContributionRow[]): OrgContributionRow[] =>
  rows.map((r) => ({ ...r, stats: parseSharedStats(r.stats) }));

export function useOrgContributions(orgId: number | null) {
  return useQuery({
    queryKey: queryKeys.org.contributions(orgId ?? 0),
    enabled: orgId !== null,
    queryFn: async (): Promise<OrgContributionRow[]> =>
      checkedContributions(
        await fetchAllPages<OrgContributionRow>((from, to) =>
          supabase
            .from('org_contributions')
            .select('id, member_id, org_id, user_id, subject_uuid, quality, quantity, unit, shelf, stats, updated_at')
            .eq('org_id', orgId!)
            .order('id')
            .range(from, to),
        ),
      ),
  });
}

/** every contribution row I publish, across my orgs — what the
 * reconciler diffs against (and deletes from) */
export function useMyContributions(enabled: boolean) {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.myOrgContributions(userId),
    enabled,
    queryFn: async (): Promise<OrgContributionRow[]> =>
      checkedContributions(
        await fetchAllPages<OrgContributionRow>((from, to) =>
          supabase
            .from('org_contributions')
            .select('id, member_id, org_id, user_id, subject_uuid, quality, quantity, unit, shelf, stats, updated_at')
            .eq('user_id', userId)
            .order('id')
            .range(from, to),
        ),
      ),
  });
}

/** the reconciler's write: minimal upserts + deletes, one mutation.
 * updated_at moves only on rows that actually changed — an unchanged
 * pool writes nothing and staleness stays honest. */
export function useReconcileContributions() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      upserts,
      deleteIds,
    }: {
      upserts: Array<{
        member_id: number;
        org_id: number;
        subject_uuid: string;
        quality: number | null;
        quantity: number;
        unit: 'scu' | 'count';
        shelf: OrgShelf;
        stats: SharedItemStats | null;
      }>;
      deleteIds: number[];
      /** the orgs whose pools moved — for invalidation */
      orgIds: number[];
    }) => {
      if (upserts.length > 0) {
        unwrap(
          await supabase
            .from('org_contributions')
            .upsert(
              upserts.map((u) => ({ ...u, user_id: userId, updated_at: new Date().toISOString() })),
              { onConflict: 'member_id,subject_uuid,quality,unit' },
            )
            .select('id'),
        );
      }
      if (deleteIds.length > 0) {
        unwrap(
          await supabase.from('org_contributions').delete().in('id', deleteIds).select('id'),
        );
      }
    },
    onSuccess: (_data, vars) => {
      void qc.invalidateQueries({ queryKey: queryKeys.myOrgContributions(userId) });
      for (const orgId of vars.orgIds) {
        void qc.invalidateQueries({ queryKey: queryKeys.org.contributions(orgId) });
      }
    },
  });
}

/** owner-only by RLS — a member's read just comes back empty, so the
 * caller gates on role to avoid a pointless request */
export function useOrgInvites(orgId: number | null, isOwner: boolean) {
  return useQuery({
    queryKey: queryKeys.org.invites(orgId ?? 0),
    enabled: orgId !== null && isOwner,
    queryFn: async (): Promise<OrgInviteRow[]> =>
      fetchAllPages<OrgInviteRow>((from, to) =>
        supabase
          .from('org_invites')
          .select('id, org_id, code, created_at, expires_at, max_uses, uses')
          .eq('org_id', orgId!)
          .order('id')
          .range(from, to),
      ),
  });
}

// ---- lifecycle ---------------------------------------------------------

function useInvalidateOrg(orgId: number | null) {
  const userId = currentUserId();
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: queryKeys.orgs(userId) });
    if (orgId !== null) {
      void qc.invalidateQueries({ queryKey: queryKeys.org.members(orgId) });
      void qc.invalidateQueries({ queryKey: queryKeys.org.contributions(orgId) });
    }
  };
}

export function useCreateOrg() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (name: string): Promise<OrgRow> =>
      unwrap(await supabase.rpc('create_org', { p_name: name })) as OrgRow,
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.orgs(userId) }),
  });
}

export function useJoinOrg() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (code: string) =>
      unwrap(await supabase.rpc('join_org', { p_code: code.trim() })),
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.orgs(userId) }),
  });
}

export function useLeaveOrg(orgId: number | null) {
  const userId = currentUserId();
  const invalidate = useInvalidateOrg(orgId);
  return useMutation({
    mutationFn: async () => {
      unwrap(
        await supabase
          .from('org_members')
          .delete()
          .eq('org_id', orgId!)
          .eq('user_id', userId)
          .select('id'),
      );
    },
    onSuccess: invalidate,
  });
}

export function useKickMember(orgId: number | null) {
  const invalidate = useInvalidateOrg(orgId);
  return useMutation({
    mutationFn: async (memberId: number) => {
      unwrap(await supabase.from('org_members').delete().eq('id', memberId).select('id'));
    },
    onSuccess: invalidate,
  });
}

export function useSetMemberRole(orgId: number | null) {
  const invalidate = useInvalidateOrg(orgId);
  return useMutation({
    mutationFn: async ({ memberId, role }: { memberId: number; role: 'owner' | 'member' }) =>
      unwrap(await supabase.rpc('set_member_role', { p_member_id: memberId, p_role: role })),
    onSuccess: invalidate,
  });
}

export function useAttachLens(orgId: number | null) {
  const invalidate = useInvalidateOrg(orgId);
  return useMutation({
    mutationFn: async (lensId: number) =>
      unwrap(await supabase.rpc('attach_lens', { p_org_id: orgId!, p_lens_id: lensId })),
    onSuccess: invalidate,
  });
}

/** detach own lens, or — as an owner — force-detach a member's
 * (the gentle lever below kick: they stay, as a viewer) */
export function useDetachLens(orgId: number | null) {
  const invalidate = useInvalidateOrg(orgId);
  return useMutation({
    // 050: `kind` detaches one shelf; none = both (a force-detach)
    mutationFn: async (arg?: { targetUserId?: string; kind?: OrgShelf }) =>
      unwrap(
        await supabase.rpc('detach_lens', {
          p_org_id: orgId!,
          p_user_id: arg?.targetUserId ?? null,
          p_kind: arg?.kind ?? null,
        }),
      ),
    onSuccess: invalidate,
  });
}

/** swap the drain order of two of MY attachments (position is
 * per-user; the column grant covers exactly this) */
export function useSwapAttachments() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (pair: [MyMembership, MyMembership]) => {
      for (const [m, other] of [
        [pair[0], pair[1]],
        [pair[1], pair[0]],
      ] as const) {
        unwrap(
          await supabase
            .from('org_members')
            .update({ position: other.position })
            .eq('id', m.id)
            .select('id'),
        );
      }
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.orgs(userId) });
      void qc.invalidateQueries({ queryKey: queryKeys.myOrgContributions(userId) });
    },
  });
}

export function useRenameOrg(orgId: number | null) {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (name: string) => {
      unwrap(await supabase.from('orgs').update({ name }).eq('id', orgId!).select('id'));
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.orgs(userId) }),
  });
}

export function useDestroyOrg() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (orgId: number) => {
      unwrap(await supabase.from('orgs').delete().eq('id', orgId).select('id'));
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.orgs(userId) }),
  });
}

export interface OrgPledgeRow {
  id: number;
  entry_id: number;
  org_id: number;
  user_id: string;
  subject_uuid: string;
  quality: number | null;
  quantity: number | string;
  unit: 'scu' | 'count';
  status: 'pledged' | 'handed_over' | 'confirmed';
  pledged_at: string;
  handed_over_at: string | null;
  confirmed_at: string | null;
}

/** my OPEN pledges across every org — the allocator's middle stage
 * (handed-over and confirmed rows claim nothing, so they stay out) */
export function useMyOpenPledges() {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.myPledges(userId),
    queryFn: async (): Promise<OrgPledgeRow[]> =>
      fetchAllPages<OrgPledgeRow>((from, to) =>
        supabase
          .from('org_pledges')
          .select('id, entry_id, org_id, user_id, subject_uuid, quality, quantity, unit, status, pledged_at, handed_over_at, confirmed_at')
          .eq('user_id', userId)
          .eq('status', 'pledged')
          .order('id')
          .range(from, to),
      ),
  });
}

/** deliveries I confirmed receipt of (confirmed_by = me) — the goods
 * physically in MY hangar on the org's behalf. The claim ladder's top
 * stage: they outrank even my personal wishlist, so a lead's own
 * plans can never quietly absorb what members handed over. Releases
 * when the fulfilled goal is removed (pledges cascade with it). */
export function useMyCustodyPledges() {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.myCustody(userId),
    queryFn: async (): Promise<OrgPledgeRow[]> =>
      fetchAllPages<OrgPledgeRow>((from, to) =>
        supabase
          .from('org_pledges')
          .select('id, entry_id, org_id, user_id, subject_uuid, quality, quantity, unit, status, pledged_at, handed_over_at, confirmed_at')
          .eq('confirmed_by', userId)
          .eq('status', 'confirmed')
          .order('id')
          .range(from, to),
      ),
  });
}

export interface OrgWishlistRow {
  id: number;
  org_id: number;
  blueprint_uuid: string;
  count: number;
  tier: number;
  lead_user_id: string | null;
  position: number;
  created_at: string;
  /** preset snapshot (00073): the curating owner's craft preset,
   * inlined — personal presets never cross RLS, so the entry carries
   * its own copy. All three null = the T3 baseline. */
  preset_name: string | null;
  preset_mode: 'precise' | 'range' | null;
  preset_values: Array<{ ordinal: number; min: number; max: number | null }> | null;
}

export function useOrgWishlist(orgId: number | null) {
  return useQuery({
    queryKey: queryKeys.org.wishlist(orgId ?? 0),
    enabled: orgId !== null,
    queryFn: async (): Promise<OrgWishlistRow[]> =>
      fetchAllPages<OrgWishlistRow>((from, to) =>
        supabase
          .from('org_wishlist')
          .select('id, org_id, blueprint_uuid, count, tier, lead_user_id, position, created_at, preset_name, preset_mode, preset_values')
          .eq('org_id', orgId!)
          .order('tier')
          .order('position')
          .order('id')
          .range(from, to),
      ),
  });
}

/** every pledge of the org — the hero board and the lead's queue */
export function useOrgPledges(orgId: number | null) {
  return useQuery({
    queryKey: queryKeys.org.pledges(orgId ?? 0),
    enabled: orgId !== null,
    queryFn: async (): Promise<OrgPledgeRow[]> =>
      fetchAllPages<OrgPledgeRow>((from, to) =>
        supabase
          .from('org_pledges')
          .select('id, entry_id, org_id, user_id, subject_uuid, quality, quantity, unit, status, pledged_at, handed_over_at, confirmed_at')
          .eq('org_id', orgId!)
          .order('id')
          .range(from, to),
      ),
  });
}

function usePledgeInvalidate(orgId: number | null) {
  const userId = currentUserId();
  const qc = useQueryClient();
  return () => {
    if (orgId !== null) void qc.invalidateQueries({ queryKey: queryKeys.org.pledges(orgId) });
    // the allocator's middle stage reads my open pledges — and the
    // claim change ripples into contributions via the reconciler
    void qc.invalidateQueries({ queryKey: queryKeys.myPledges(userId) });
    // confirming moves a row into my custody (the ladder's top stage)
    void qc.invalidateQueries({ queryKey: queryKeys.myCustody(userId) });
    void qc.invalidateQueries({ queryKey: queryKeys.orgNotices(userId) });
  };
}

export interface OrgWishlistEntryInput {
  blueprint_uuid: string;
  count: number;
  tier: number;
  lead_user_id: string | null;
  /** omitted = append after the org's last entry */
  position?: number;
  preset_name?: string | null;
  preset_mode?: 'precise' | 'range' | null;
  preset_values?: Array<{ ordinal: number; min: number; max: number | null }> | null;
}

async function insertOrgWishlistEntry(orgId: number, entry: OrgWishlistEntryInput) {
  let position = entry.position;
  if (position === undefined) {
    const last = unwrap<Array<{ position: number }>>(
      await supabase
        .from('org_wishlist')
        .select('position')
        .eq('org_id', orgId)
        .order('position', { ascending: false })
        .limit(1),
    );
    position = (last[0]?.position ?? -1) + 1;
  }
  unwrap(
    await supabase
      .from('org_wishlist')
      .insert({ ...entry, position, org_id: orgId })
      .select('id'),
  );
}

/** the ONLY add door (crafting page's "+ Org" — goals are preset
 * cards, never typed in on the org page): org picked at click time */
export function useAddOrgWishlistEntryToOrg() {
  const qc = useQueryClient();
  const userId = currentUserId();
  return useMutation({
    mutationFn: async ({ org_id, ...entry }: OrgWishlistEntryInput & { org_id: number }) =>
      insertOrgWishlistEntry(org_id, entry),
    onSuccess: (_data, vars) => {
      void qc.invalidateQueries({ queryKey: queryKeys.org.wishlist(vars.org_id) });
      void qc.invalidateQueries({ queryKey: queryKeys.orgNotices(userId) });
    },
  });
}

export function useUpdateOrgWishlistEntry(orgId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      patch,
    }: {
      id: number;
      patch: Partial<Pick<OrgWishlistRow, 'count' | 'tier' | 'lead_user_id' | 'position'>>;
    }) => {
      unwrap(await supabase.from('org_wishlist').update(patch).eq('id', id).select('id'));
    },
    onSuccess: () =>
      void qc.invalidateQueries({ queryKey: queryKeys.org.wishlist(orgId ?? 0) }),
  });
}

export function useRemoveOrgWishlistEntry(orgId: number | null) {
  const qc = useQueryClient();
  const invalidatePledges = usePledgeInvalidate(orgId);
  return useMutation({
    mutationFn: async (id: number) => {
      unwrap(await supabase.from('org_wishlist').delete().eq('id', id).select('id'));
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.org.wishlist(orgId ?? 0) });
      invalidatePledges(); // entry deletion cascades its pledges
    },
  });
}

export function usePledge(orgId: number | null) {
  const userId = currentUserId();
  const invalidate = usePledgeInvalidate(orgId);
  return useMutation({
    mutationFn: async (pledge: {
      entry_id: number;
      subject_uuid: string;
      quality: number | null;
      quantity: number;
      unit: 'scu' | 'count';
    }) => {
      unwrap(
        await supabase
          .from('org_pledges')
          .insert({ ...pledge, org_id: orgId!, user_id: userId })
          .select('id'),
      );
    },
    onSuccess: invalidate,
  });
}

export function useUpdatePledge(orgId: number | null) {
  const invalidate = usePledgeInvalidate(orgId);
  return useMutation({
    mutationFn: async ({
      id,
      patch,
    }: {
      id: number;
      patch: { quality: number | null; quantity: number };
    }) => {
      unwrap(await supabase.from('org_pledges').update(patch).eq('id', id).select('id'));
    },
    onSuccess: invalidate,
  });
}

export function useWithdrawPledge(orgId: number | null) {
  const invalidate = usePledgeInvalidate(orgId);
  return useMutation({
    mutationFn: async (id: number) => {
      unwrap(await supabase.from('org_pledges').delete().eq('id', id).select('id'));
    },
    onSuccess: invalidate,
  });
}

/** transition 1 (SECDEF): pledger marks the goods with the lead */
export function useHandOverPledge(orgId: number | null) {
  const invalidate = usePledgeInvalidate(orgId);
  return useMutation({
    mutationFn: async (id: number): Promise<OrgPledgeRow> =>
      unwrap(await supabase.rpc('hand_over_pledge', { p_pledge_id: id })) as OrgPledgeRow,
    onSuccess: invalidate,
  });
}

/** transition 2 (SECDEF): the lead's authoritative "delivered" */
export function useConfirmPledge(orgId: number | null) {
  const invalidate = usePledgeInvalidate(orgId);
  return useMutation({
    mutationFn: async (id: number): Promise<OrgPledgeRow> =>
      unwrap(await supabase.rpc('confirm_pledge', { p_pledge_id: id })) as OrgPledgeRow,
    onSuccess: invalidate,
  });
}

// ---- org lenses (00072: lenses rows with org_id, the whole 021 stack) ----

export interface OrgLensRow {
  id: number;
  org_id: number;
  name: string;
  kind: string;
  position: number;
  created_at: string;
}

export interface OrgLensData {
  lenses: OrgLensRow[];
  /** LITERALLY the personal editor's lens_rules shape — one type, so
   * a grammar change (039) can never fork the two editors again */
  rules: LensRuleRow[];
}

/** per kind since 00098 */
export const MAX_ORG_LENSES = 5;

export function useOrgLenses(orgId: number | null) {
  return useQuery({
    queryKey: queryKeys.org.lenses(orgId ?? 0),
    enabled: orgId !== null,
    queryFn: async (): Promise<OrgLensData> => {
      const lenses = await fetchAllPages<OrgLensRow>((from, to) =>
        supabase
          .from('lenses')
          .select('id, org_id, name, kind, position, created_at')
          .eq('org_id', orgId!)
          .order('position')
          .order('id')
          .range(from, to),
      );
      const ids = lenses.map((l) => l.id);
      if (ids.length === 0) return { lenses, rules: [] };
      const rules = await fetchAllPages<OrgLensData['rules'][number]>((from, to) =>
        supabase
          .from('lens_rules')
          .select('id, lens_id, kind, subject_uuids, subject_category, quality_min, quality_max, max_quantity, all_but, quantity_scope, unit, is_final, position')
          .in('lens_id', ids)
          .order('lens_id')
          .order('position')
          .order('id')
          .range(from, to),
      );
      return { lenses, rules };
    },
  });
}

export function useCreateOrgLens(orgId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      name,
      position,
      kind = 'materials',
    }: {
      name: string;
      position: number;
      /** 050: the shelf of the pool the lens runs over */
      kind?: OrgShelf;
    }) => {
      unwrap(
        await supabase
          .from('lenses')
          .insert({ org_id: orgId!, name, position, kind })
          .select('id'),
      );
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.org.lenses(orgId ?? 0) }),
  });
}

export function useDeleteOrgLens(orgId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      unwrap(await supabase.from('lenses').delete().eq('id', id).select('id'));
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.org.lenses(orgId ?? 0) });
      void qc.invalidateQueries({ queryKey: queryKeys.org.lensShares(orgId ?? 0) });
    },
  });
}

/** the personal editor's save idiom (insert new rules, drop old ids) */
export function useSaveOrgLens(orgId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      lensId,
      name,
      rules,
      oldRuleIds,
    }: {
      lensId: number;
      name: string;
      rules: Array<Omit<OrgLensData['rules'][number], 'id' | 'lens_id' | 'position'>>;
      oldRuleIds: number[];
    }) => {
      unwrap(await supabase.from('lenses').update({ name }).eq('id', lensId).select('id'));
      if (rules.length > 0) {
        unwrap(
          await supabase
            .from('lens_rules')
            .insert(rules.map((r, i) => ({ ...r, lens_id: lensId, position: i })))
            .select('id'),
        );
      }
      if (oldRuleIds.length > 0) {
        unwrap(await supabase.from('lens_rules').delete().in('id', oldRuleIds).select('id'));
      }
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.org.lenses(orgId ?? 0) }),
  });
}

/** org-lens share links (any owner manages all of them) */
export function useOrgLensShares(orgId: number | null, lensIds: number[]) {
  return useQuery({
    queryKey: queryKeys.org.lensShares(orgId ?? 0),
    enabled: orgId !== null && lensIds.length > 0,
    queryFn: async () => {
      const r = await supabase
        .from('lens_shares')
        .select('id, lens_id, name, live, one_off, slug, snapshot_at, consumed_at, recorded_build, payload, game_version_id, created_at')
        .in('lens_id', lensIds)
        .order('lens_id')
        .order('id');
      if (r.error) throw new Error(r.error.message);
      return (r.data ?? []) as Array<{
        id: number;
        lens_id: number;
        name: string;
        live: boolean;
        one_off: boolean;
        slug: string;
        snapshot_at: string;
        consumed_at: string | null;
        recorded_build: string | null;
        payload: { rows: Array<{ subject_uuid: string; quality: number | null; quantity: number; unit: string }> };
        game_version_id: number | null;
        created_at: string;
      }>;
    },
  });
}

export function useCreateOrgLensShare(orgId: number | null) {
  const qc = useQueryClient();
  const userId = currentUserId();
  return useMutation({
    mutationFn: async (share: {
      lens_id: number;
      name: string;
      live: boolean;
      one_off: boolean;
      payload: unknown;
      game_version_id: number | null;
      recorded_build: string | null;
    }) => {
      unwrap(
        await supabase
          .from('lens_shares')
          .insert({ ...share, user_id: userId, slug: makeSlug() })
          .select('id'),
      );
    },
    onSuccess: () =>
      void qc.invalidateQueries({ queryKey: queryKeys.org.lensShares(orgId ?? 0) }),
  });
}

export function useUpdateOrgLensShare(orgId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      patch,
    }: {
      id: number;
      patch: {
        payload?: unknown;
        snapshot_at?: string;
        game_version_id?: number | null;
        recorded_build?: string | null;
      };
    }) => {
      unwrap(await supabase.from('lens_shares').update(patch).eq('id', id).select('id'));
    },
    onSuccess: () =>
      void qc.invalidateQueries({ queryKey: queryKeys.org.lensShares(orgId ?? 0) }),
  });
}

export function useDeleteOrgLensShare(orgId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      unwrap(await supabase.from('lens_shares').delete().eq('id', id).select('id'));
    },
    onSuccess: () =>
      void qc.invalidateQueries({ queryKey: queryKeys.org.lensShares(orgId ?? 0) }),
  });
}

export interface OrgNotices {
  /** hand-overs waiting on MY confirmation (I lead those entries) */
  awaitingConfirm: number;
  /** open wishlist goals across ALL my orgs — the collaboration
   * surface itself (you joined to collaborate); fulfilled goals are
   * removed, so the count breathes with the actual workload */
  openEntries: number;
}

/** the in-app notice feed (spec: no push — a badge, derived from
 * queries). RLS scopes both reads to my orgs; render only signed in. */
export function useOrgNotices(memberships: MyMembership[]) {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.orgNotices(userId),
    enabled: memberships.length > 0,
    queryFn: async (): Promise<OrgNotices> => {
      const entries = await fetchAllPages<OrgWishlistRow>((from, to) =>
        supabase
          .from('org_wishlist')
          .select('id, org_id, blueprint_uuid, count, tier, lead_user_id, position, created_at, preset_name, preset_mode, preset_values')
          .order('id')
          .range(from, to),
      );
      const pledges = await fetchAllPages<OrgPledgeRow>((from, to) =>
        supabase
          .from('org_pledges')
          .select('id, entry_id, org_id, user_id, subject_uuid, quality, quantity, unit, status, pledged_at, handed_over_at, confirmed_at')
          .order('id')
          .range(from, to),
      );
      const defaultLead = new Map(
        memberships
          .filter((m) => m.org !== null)
          .map((m) => [m.org_id, m.org!.default_lead_user_id]),
      );
      const leadOf = new Map(
        entries.map((e) => [e.id, e.lead_user_id ?? defaultLead.get(e.org_id) ?? null]),
      );
      const awaitingConfirm = pledges.filter(
        (p) => p.status === 'handed_over' && leadOf.get(p.entry_id) === userId,
      ).length;
      return { awaitingConfirm, openEntries: entries.length };
    },
  });
}

/** what an invitation link carries: the join page, not a bare code */
export function inviteUrl(code: string): string {
  return `${window.location.origin}/i/${code}`;
}

export interface InvitePreview {
  valid: boolean;
  org_id?: number;
  name?: string;
  description?: string | null;
  discord_url?: string | null;
  rsi_url?: string | null;
  member_count?: number;
  already_member?: boolean;
}

/** the invitation page's read — SECDEF, authenticated only (a
 * logged-out visitor never calls this; they get the static gate) */
export function useInvitePreview(code: string | null) {
  return useQuery({
    queryKey: queryKeys.invitePreview(code ?? ''),
    enabled: code !== null,
    queryFn: async (): Promise<InvitePreview> =>
      unwrap(await supabase.rpc('invite_preview', { p_code: code! })) as InvitePreview,
  });
}

/** owner-edited org profile (00070) */
export function useUpdateOrgProfile(orgId: number | null) {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (patch: {
      description: string | null;
      discord_url: string | null;
      rsi_url: string | null;
    }) => {
      unwrap(await supabase.from('orgs').update(patch).eq('id', orgId!).select('id'));
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.orgs(userId) }),
  });
}

/** mint an invite code — expiry in days (≤7), uses ≤50 (00068 checks) */
export function useMintInvite(orgId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ days, maxUses }: { days: number; maxUses: number }): Promise<OrgInviteRow> =>
      unwrap(
        await supabase
          .from('org_invites')
          .insert({
            org_id: orgId!,
            code: makeSlug(),
            expires_at: new Date(Date.now() + days * 86_400_000).toISOString(),
            max_uses: maxUses,
          })
          .select('id, org_id, code, created_at, expires_at, max_uses, uses')
          .single(),
      ),
    onSuccess: () =>
      void qc.invalidateQueries({ queryKey: queryKeys.org.invites(orgId ?? 0) }),
  });
}

export function useRevokeInvite(orgId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (inviteId: number) => {
      unwrap(await supabase.from('org_invites').delete().eq('id', inviteId).select('id'));
    },
    onSuccess: () =>
      void qc.invalidateQueries({ queryKey: queryKeys.org.invites(orgId ?? 0) }),
  });
}
