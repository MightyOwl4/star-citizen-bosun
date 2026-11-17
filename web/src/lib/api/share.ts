/**
 * Ship share links (feature 027d/e): a public, revocable URL for one
 * ship + a frozen snapshot of its loadout. One fleet_share row per
 * ship — the slug persists, so the link stays stable across visits
 * and across snapshot refreshes. Stopping a share leaves a tombstone:
 * the payload is dropped, the slug survives, the public page names
 * only the ship model, and sharing again revives the same URL (00052).
 * Deleting the ship cascades the row away. The snapshot pins
 * the owner's catalog version and carries each crafted part's slot
 * mix, so a link shows the same numbers months later. Visitors read
 * through the shared_ship RPC — never the tables.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/query';
import { currentUserId } from '@/lib/session';
import { supabase } from '@/lib/supabase/client';

export interface ShipShareRow {
  ship_id: string;
  slug: string;
  created_at: string;
  /** when the frozen payload was last (re)taken */
  snapshot_at: string;
  game_version_id: number | null;
  /** set while sharing is stopped — the link is kept, the payload is gone */
  revoked_at: string | null;
}

export interface SharedSlot {
  ordinal: number;
  quality: number;
}

/** what a stopped share still tells a visitor: the model, nothing else */
export interface SharedTombstone {
  revoked: true;
  vehicle_uuid: string;
}

export interface SharedShip {
  revoked: false;
  ship: { vehicle_uuid: string; name: string; recorded_build: string };
  /** the owner's public handle (00016) — nothing else leaves the account */
  owner: string | null;
  loadout: Array<{
    slot_key: string;
    /** null = an explicitly empty port (030) */
    item_uuid: string | null;
    quality: number | null;
    /** the crafted part's ingredient mix; null = uniform at `quality` */
    slots: SharedSlot[] | null;
  }>;
  snapshot_at: string;
  /** the catalog the owner shared against — the viewer resolves against it */
  game_version: { id: number; channel: string; build: string } | null;
}

/** 12 chars of base64url — ~72 bits, unguessable */
export function makeSlug(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(9));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_');
}

export function shareUrl(slug: string): string {
  return `${window.location.origin}/s/${slug}`;
}

export function useShipShare(shipId: string | null) {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.fleetShare(userId, shipId ?? ''),
    enabled: shipId !== null,
    queryFn: async (): Promise<ShipShareRow | null> => {
      const r = await supabase
        .from('fleet_share')
        .select('ship_id, slug, created_at, snapshot_at, game_version_id, revoked_at')
        .eq('ship_id', shipId)
        .maybeSingle();
      if (r.error) throw new Error(r.error.message);
      return r.data;
    },
  });
}

/** every ship share of yours, live and stopped — the Fleet page marks
 * the cards that have a live link */
export function useShipShares() {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.fleetShares(userId),
    queryFn: async (): Promise<ShipShareRow[]> => {
      const r = await supabase
        .from('fleet_share')
        .select('ship_id, slug, created_at, snapshot_at, game_version_id, revoked_at')
        .order('created_at');
      if (r.error) throw new Error(r.error.message);
      return r.data;
    },
  });
}

export interface ShareInput {
  shipId: string;
  versionId: number;
}

/** create-or-refresh: a new ship gets a fresh slug, an existing link
 * keeps its slug and takes a new snapshot */
export function useShareShip() {
  const qc = useQueryClient();
  const userId = currentUserId();
  return useMutation({
    mutationFn: async ({ shipId, versionId }: ShareInput): Promise<ShipShareRow> => {
      const r = await supabase
        .rpc('share_ship', { p_ship_id: shipId, p_game_version_id: versionId, p_slug: makeSlug() })
        .single();
      if (r.error) throw new Error(r.error.message);
      return r.data as ShipShareRow;
    },
    onSuccess: (row) => {
      void qc.invalidateQueries({ queryKey: queryKeys.fleetShares(userId) });
      void qc.invalidateQueries({ queryKey: queryKeys.sharedShip(row.slug) });
    },
  });
}

/** stop sharing: drop the payload, keep the slug (tombstone) */
export function useStopSharing() {
  const qc = useQueryClient();
  const userId = currentUserId();
  return useMutation({
    mutationFn: async (shipId: string): Promise<void> => {
      const r = await supabase
        .from('fleet_share')
        .update({ payload: null, revoked_at: new Date().toISOString() })
        .eq('ship_id', shipId);
      if (r.error) throw new Error(r.error.message);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.fleetShares(userId) }),
  });
}

/** the anonymous read — a tombstone when sharing stopped, null when
 * the slug never existed (or the ship is gone) */
export function useSharedShip(slug: string) {
  return useQuery({
    queryKey: queryKeys.sharedShip(slug),
    enabled: slug !== '',
    queryFn: async (): Promise<SharedShip | SharedTombstone | null> => {
      const r = await supabase.rpc('shared_ship', { p_slug: slug });
      if (r.error) throw new Error(r.error.message);
      return (r.data as SharedShip | SharedTombstone | null) ?? null;
    },
  });
}
