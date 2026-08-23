/**
 * Ship share links (feature 027d): a public, revocable URL for one
 * ship + its loadout. One fleet_share row per ship — the slug
 * persists, so the link stays stable across visits; revoking deletes
 * the row and a later share mints a fresh slug (old links stay dead).
 * Visitors read through the shared_ship RPC — never the tables.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/query';
import { currentUserId } from '@/lib/session';
import { supabase } from '@/lib/supabase/client';

export interface ShipShareRow {
  ship_id: string;
  slug: string;
  created_at: string;
}

export interface SharedShip {
  ship: { vehicle_uuid: string; name: string; recorded_build: string };
  /** the owner's public handle (00016) — nothing else leaves the account */
  owner: string | null;
  loadout: Array<{ slot_key: string; item_uuid: string; quality: number | null }>;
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
        .select('ship_id, slug, created_at')
        .eq('ship_id', shipId)
        .maybeSingle();
      if (r.error) throw new Error(r.error.message);
      return r.data;
    },
  });
}

export function useCreateShare() {
  const qc = useQueryClient();
  const userId = currentUserId();
  return useMutation({
    mutationFn: async (shipId: string): Promise<ShipShareRow> => {
      const r = await supabase
        .from('fleet_share')
        .insert({ ship_id: shipId, slug: makeSlug() })
        .select('ship_id, slug, created_at')
        .single();
      if (r.error) throw new Error(r.error.message);
      return r.data;
    },
    onSuccess: (_d, shipId) =>
      void qc.invalidateQueries({ queryKey: queryKeys.fleetShare(userId, shipId) }),
  });
}

export function useRevokeShare() {
  const qc = useQueryClient();
  const userId = currentUserId();
  return useMutation({
    mutationFn: async (shipId: string): Promise<void> => {
      const r = await supabase.from('fleet_share').delete().eq('ship_id', shipId);
      if (r.error) throw new Error(r.error.message);
    },
    onSuccess: (_d, shipId) =>
      void qc.invalidateQueries({ queryKey: queryKeys.fleetShare(userId, shipId) }),
  });
}

/** the anonymous read — null when the slug is revoked or unknown */
export function useSharedShip(slug: string) {
  return useQuery({
    queryKey: queryKeys.sharedShip(slug),
    enabled: slug !== '',
    queryFn: async (): Promise<SharedShip | null> => {
      const r = await supabase.rpc('shared_ship', { p_slug: slug });
      if (r.error) throw new Error(r.error.message);
      return (r.data as SharedShip | null) ?? null;
    },
  });
}
