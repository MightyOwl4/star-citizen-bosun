import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      retry: 1,
    },
  },
});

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
    vehicles: (versionId: number) => ['crafting', versionId, 'vehicles'] as const,
    vehiclePorts: (versionId: number, vehicleUuid: string) =>
      ['crafting', versionId, 'vehicle', vehicleUuid, 'ports'] as const,
    vehicleStats: (versionId: number, vehicleUuid: string) =>
      ['crafting', versionId, 'vehicle', vehicleUuid, 'stats'] as const,
  },
  fleet: (userId: string) => ['fleet', userId] as const,
  fleetLoadout: (userId: string, shipId: string) => ['fleet', userId, 'loadout', shipId] as const,
  fleetShare: (userId: string, shipId: string) => ['fleet', userId, 'share', shipId] as const,
  // the public view — keyed by slug alone, no user in sight
  sharedShip: (slug: string) => ['sharedShip', slug] as const,
  // Inventory keys are user-scoped, NOT version-scoped: holdings span
  // game patches (FR-006).
  materials: {
    holdings: (userId: string) => ['materials', userId, 'holdings'] as const,
    compositions: (userId: string) => ['materials', userId, 'compositions'] as const,
  },
  // Stash (item holdings) reads the same holdings cache as Materials;
  // only the per-slot ingredient qualities get their own key.
  stash: {
    slotQualities: (userId: string) => ['stash', userId, 'slotQualities'] as const,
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
  },
  trades: (userId: string) => ['trades', userId] as const,
  // hourly cron-written, global like prices
  puVersions: ['puVersions'] as const,
  blueprintFlags: (userId: string) => ['blueprintFlags', userId] as const,
  integrations: (userId: string) => ['integrations', userId] as const,
  settings: (userId: string) => ['settings', userId] as const,
  wishlist: (userId: string) => ['wishlist', userId] as const,
  // RESERVED shapes for the parked Lenses/Orgs expansion (adopt-now #5,
  // docs/lenses-orgs-feasibility.md) — add the factories when the
  // features land, but nothing else may claim these prefixes:
  //   lens data, user-scoped:  ['lenses', userId]
  //   org data, ORG-scoped:    ['org', orgId, 'members' | 'contributions' | 'wishlist']
} as const;
