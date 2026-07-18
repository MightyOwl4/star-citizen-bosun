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
    materialUsage: (versionId: number, materialUuid: string) =>
      ['crafting', versionId, 'material', materialUuid, 'usage'] as const,
    qualityTiers: (versionId: number, materialUuid: string) =>
      ['crafting', versionId, 'material', materialUuid, 'qualityTiers'] as const,
    allQualityTiers: (versionId: number) => ['crafting', versionId, 'qualityTiers'] as const,
    locations: (versionId: number) => ['crafting', versionId, 'locations'] as const,
  },
  // Inventory keys are user-scoped, NOT version-scoped: holdings span
  // game patches (FR-006).
  materials: {
    holdings: (userId: string) => ['materials', userId, 'holdings'] as const,
    compositions: (userId: string) => ['materials', userId, 'compositions'] as const,
  },
} as const;
