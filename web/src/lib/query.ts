import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { reportError } from '@/lib/report';
import { isSignedIn } from '@/lib/session';

/** a session-state error, not a bug: the token lapsed */
export function isAuthExpiry(err: unknown): boolean {
  const e = err as { status?: number; code?: string; message?: string } | null;
  if (!e) return false;
  if (e.status === 401 || e.code === 'PGRST301') return true;
  // any JWT complaint is the session, not the code: expired, invalid,
  // "issued at future" (the visitor's clock is behind — BOSUN-3)
  return /\bjwt\b|refresh token/i.test(e.message ?? '');
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** the key minus any uuid in it: user-scoped keys embed the user id
 * and the privacy posture (028, /privacy) promises Sentry never sees
 * one. Catalog uuids go too — the key's shape is what identifies the
 * failing read, not which row. Exported for the test. */
export function redactKey(key: readonly unknown[]): unknown[] {
  return key.map((k) => (typeof k === 'string' && UUID_RE.test(k) ? '<uuid>' : k));
}

/** every failed read or write lands in one place (028) — the key
 * says which, the payload never travels */
export function reportQueryError(err: unknown, key: readonly unknown[], kind: 'query' | 'mutation' = 'query'): void {
  if (isAuthExpiry(err)) return;
  // signed out, a user-table read runs on the anon key, which has no
  // grant: "permission denied" is session state, not a bug (BOSUN-B/C)
  const msg = (err as { message?: string } | null)?.message ?? '';
  if (!isSignedIn() && /permission denied/i.test(msg)) return;
  reportError(err, { key: JSON.stringify(redactKey(key)), kind });
}

export const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (err, query) => reportQueryError(err, query.queryKey, 'query'),
  }),
  mutationCache: new MutationCache({
    onError: (err, _vars, _ctx, mutation) =>
      reportQueryError(err, mutation.options.mutationKey ?? ['mutation'], 'mutation'),
  }),
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      retry: 1,
    },
  },
});

// ---- cross-tab freshness (2026-09-16) -------------------------------
// User data can change from ANOTHER tab (a preset delete on the
// crafting page cascading into wishes) and staleTime would sit on the
// stale view for a minute. On tab focus every user-scoped cache is
// marked stale and active queries refetch; versioned snapshots and
// cron-written globals stay put. Structural sharing keeps unchanged
// payloads referentially identical, so views can tell a real change
// from a mere refetch — the wishlist's refresh pulse keys off this.
const STATIC_ROOTS = new Set(['crafting', 'gameVersions', 'prices', 'puVersions', 'patchCycle', 'sharedShip', 'sharedLens']);
let focusSyncAt = 0;

/** ms since the last focus revalidation — Infinity before the first */
export function sinceFocusSync(): number {
  return focusSyncAt === 0 ? Infinity : Date.now() - focusSyncAt;
}

/** call on window focus / tab becoming visible */
export function focusRevalidate(): void {
  if (Date.now() - focusSyncAt < 10_000) return; // gentle throttle
  focusSyncAt = Date.now();
  void queryClient.invalidateQueries({
    predicate: (q) => !STATIC_ROOTS.has(String(q.queryKey[0])),
  });
}

/**
 * Central query-key factory — never hand-write a key array in a hook.
 * Crafting keys are version-scoped (FR-012/013): the selected game
 * version id is part of the key, so switching versions re-partitions
 * the cache instead of refetching over stale entries.
 */
export const queryKeys = {
  gameVersions: ['gameVersions'] as const,
  crafting: {
    items: (versionId: number) => ['crafting', versionId, 'items'] as const,
    materials: (versionId: number) => ['crafting', versionId, 'materials'] as const,
    blueprints: (versionId: number) => ['crafting', versionId, 'blueprints'] as const,
    blueprintEdges: (versionId: number, blueprintUuid: string) =>
      ['crafting', versionId, 'blueprint', blueprintUuid, 'edges'] as const,
    rewardPools: (versionId: number, blueprintUuid: string) =>
      ['crafting', versionId, 'blueprint', blueprintUuid, 'rewardPools'] as const,
    meta: (versionId: number) => ['crafting', versionId, 'meta'] as const,
    qualityTiers: (versionId: number, materialUuid: string) =>
      ['crafting', versionId, 'material', materialUuid, 'qualityTiers'] as const,
    allQualityTiers: (versionId: number) => ['crafting', versionId, 'qualityTiers'] as const,
    locations: (versionId: number) => ['crafting', versionId, 'locations'] as const,
    slots: (versionId: number) => ['crafting', versionId, 'slots'] as const,
    slotOptions: (versionId: number) => ['crafting', versionId, 'slotOptions'] as const,
    slotModifiers: (versionId: number) => ['crafting', versionId, 'slotModifiers'] as const,
    properties: (versionId: number) => ['crafting', versionId, 'properties'] as const,
    dismantleBlacklist: (versionId: number) =>
      ['crafting', versionId, 'dismantleBlacklist'] as const,
    itemStats: (versionId: number, itemUuid: string) =>
      ['crafting', versionId, 'item', itemUuid, 'stats'] as const,
    itemStatsByKey: (versionId: number, keys: string) =>
      ['crafting', versionId, 'itemStatsByKey', keys] as const,
    vehicles: (versionId: number) => ['crafting', versionId, 'vehicles'] as const,
    vehiclePorts: (versionId: number, vehicleUuid: string) =>
      ['crafting', versionId, 'vehicle', vehicleUuid, 'ports'] as const,
    vehicleStats: (versionId: number, vehicleUuid: string) =>
      ['crafting', versionId, 'vehicle', vehicleUuid, 'stats'] as const,
  },
  /** the player's own users row: handle, and whether it was chosen (00118) */
  profile: (userId: string) => ['profile', userId] as const,
  fleet: (userId: string) => ['fleet', userId] as const,
  // the holdings audit log read back for items (031)
  history: (userId: string) => ['history', userId] as const,
  fleetLoadout: (userId: string, shipId: string) => ['fleet', userId, 'loadout', shipId] as const,
  /** every ship share of the user's — a prefix of fleetShare, so one
   * invalidation refreshes the list and the per-ship reads together */
  fleetShares: (userId: string) => ['fleet', userId, 'share'] as const,
  fleetShare: (userId: string, shipId: string) => ['fleet', userId, 'share', shipId] as const,
  // the public view — keyed by slug alone, no user in sight
  sharedShip: (slug: string) => ['sharedShip', slug] as const,
  // Inventory keys are user-scoped, NOT version-scoped: holdings span
  // game patches (FR-006).
  materials: {
    holdings: (userId: string) => ['materials', userId, 'holdings'] as const,
    compositions: (userId: string) => ['materials', userId, 'compositions'] as const,
    // box rows under material holdings (042)
    boxes: (userId: string) => ['materials', userId, 'boxes'] as const,
  },
  // Stash (item holdings) reads the same holdings cache as Materials;
  // only the per-slot ingredient qualities get their own key.
  stash: {
    slotQualities: (userId: string) => ['stash', userId, 'slotQualities'] as const,
    // 051: the player's sets (lists of Stash lines)
    sets: (userId: string) => ['stash', userId, 'sets'] as const,
  },
  presets: (userId: string, itemUuid: string) =>
    ['presets', userId, itemUuid] as const,
  refinery: (userId: string) => ['refinery', userId] as const,
  transits: (userId: string) => ['transits', userId] as const,
  // price snapshots are global (cron-written), not user- or
  // version-scoped — freshness rides on fetched_at
  prices: {
    market: ['prices', 'market'] as const,
    commodities: ['prices', 'commodities'] as const,
    // feature 024 — daily, per (material, exact quality, op)
    estimates: ['prices', 'estimates'] as const,
    // 045 — subject uuid → UEX item id, for the tie-time item check
    uexItemIds: ['prices', 'uexItemIds'] as const,
  },
  trades: (userId: string) => ['trades', userId] as const,
  // hourly cron-written, global like prices
  puVersions: ['puVersions'] as const,
  // CIG's patch calendar, written by the patch watch (052)
  patchCycle: ['patchCycle'] as const,
  blueprintFlags: (userId: string) => ['blueprintFlags', userId] as const,
  integrations: (userId: string) => ['integrations', userId] as const,
  /** 055: the account's MCP connections (read grants) — never a token */
  connections: (userId: string) => ['connections', userId] as const,
  /** 056: the logbook the desktop app keeps — owner-only, never shared */
  logbook: (userId: string) => ['logbook', userId] as const,
  logbookState: (userId: string) => ['logbook', userId, 'state'] as const,
  logbookCounts: (userId: string) => ['logbook', userId, 'counts'] as const,
  /** 059: a summary over the logbook — cleared with it */
  logbookInsight: (userId: string, what: string) => ['logbook', userId, 'insight', what] as const,
  /** 058: the raw material pending actions are derived from */
  pendingSource: (userId: string, versionId: number) => ['logbook', userId, 'pending', versionId] as const,
  /** 056: the game's location codes → names (game data) */
  placeCodes: ['placeCodes'] as const,
  /** 045: the UEX account row (no key) and the lens → listing feeds */
  uexAccount: (userId: string) => ['uex', userId, 'account'] as const,
  uexFeeds: (userId: string) => ['uex', userId, 'feeds'] as const,
  /** 072: the UEX monitor — watches, their hits, the tier, when the feed was read */
  uexWatches: (userId: string) => ['uexMonitor', userId, 'watches'] as const,
  uexWatchHits: (userId: string) => ['uexMonitor', userId, 'hits'] as const,
  uexTier: (userId: string) => ['uexMonitor', userId, 'tier'] as const,
  uexFeedState: ['uexMonitor', 'feedState'] as const,
  settings: (userId: string) => ['settings', userId] as const,
  /** 060: the saved time zone — its own row, read apart from the preferences */
  timezone: (userId: string) => ['settings-timezone', userId] as const,
  wishlist: (userId: string) => ['wishlist', userId] as const,
  // every preset with values, the wishlist's one read — preset
  // mutations must invalidate BOTH this and their per-item key
  wishlistPresets: (userId: string) => ['wishlist', userId, 'presets'] as const,
  craftLog: (userId: string) => ['craftLog', userId] as const,
  // Locker (035): the worn loadout is a kit row; slots covers every
  // kit's rows in one read (RLS-scoped), the page slices it
  locker: {
    kits: (userId: string) => ['locker', userId, 'kits'] as const,
    slots: (userId: string) => ['locker', userId, 'slots'] as const,
  },
  // Lenses (021): lenses + rules in one user-scoped read; ALL the
  // user's share links in one read (00065 — the live reconciler
  // watches every lens at once); the public view keyed by slug
  // alone, no user in sight
  lenses: (userId: string) => ['lenses', userId] as const,
  lensShares: (userId: string) => ['lenses', userId, 'shares'] as const,
  sharedLens: (slug: string) => ['sharedLens', slug] as const,
  // Orgs (022): my memberships ride the user; everything inside an
  // org is ORG-scoped — the prefix reserved since the feasibility
  // study, claimed 2026-10-24
  orgs: (userId: string) => ['orgs', userId] as const,
  // every contribution row I publish, across my orgs — the
  // reconciler's stored side
  myOrgContributions: (userId: string) => ['orgs', userId, 'contributions'] as const,
  // the /i/<code> invitation page's preview, keyed by code alone
  invitePreview: (code: string) => ['invitePreview', code] as const,
  // my OPEN pledges across orgs — the allocator's middle claim stage
  myPledges: (userId: string) => ['orgs', userId, 'pledges'] as const,
  // deliveries I confirmed receipt of — lead custody, the claim
  // ladder's TOP stage (org goods in my hangar outrank my own plans)
  myCustody: (userId: string) => ['orgs', userId, 'custody'] as const,
  org: {
    members: (orgId: number) => ['org', orgId, 'members'] as const,
    contributions: (orgId: number) => ['org', orgId, 'contributions'] as const,
    invites: (orgId: number) => ['org', orgId, 'invites'] as const,
    wishlist: (orgId: number) => ['org', orgId, 'wishlist'] as const,
    pledges: (orgId: number) => ['org', orgId, 'pledges'] as const,
    lenses: (orgId: number) => ['org', orgId, 'lenses'] as const,
    lensShares: (orgId: number) => ['org', orgId, 'lensShares'] as const,
  },
  // cross-org notice feeds (badge on the Orgs nav item)
  orgNotices: (userId: string) => ['orgs', userId, 'notices'] as const,
} as const;
