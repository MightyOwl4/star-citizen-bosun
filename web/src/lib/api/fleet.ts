/**
 * Fleet hooks (feature 013): the player's ships. A ship's id doubles
 * as a storage key — item entries aboard use holdings.location_uuid =
 * fleet.id — so removing a ship never deletes entries (they render as
 * "(unknown ship)" until re-homed).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { withChannel } from '@/lib/api/channel';
import { queryKeys } from '@/lib/query';
import { currentUserId } from '@/lib/session';
import { holdingsChanged } from '@/lib/api/holdingsMutations';
import type { VehicleRow } from '@/types/crafting';

function unwrap<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  if (result.data === null) throw new Error('empty response');
  return result.data;
}

export interface FleetShip {
  id: string;
  user_id: string;
  vehicle_uuid: string;
  /** custom name; '' falls back to the vehicle's model name */
  name: string;
  recorded_build: string;
  created_at: string;
  /** the user's own order (027c); null = never placed, sorts last */
  position: number | null;
  /** hangar-bay group (followup) — '' is the unnamed default bay */
  group_label: string;
}

/** Custom name wins; the model name is the natural fallback. */
/** model first, the optional title after: "M80 · My crafted brawler-hauler" */
export function shipDisplayName(ship: FleetShip, vehicle: VehicleRow | undefined): string {
  const model = vehicle?.name ?? '';
  const title = ship.name.trim();
  if (model && title) return `${model} · ${title}`;
  return model || title || '(unknown ship)';
}

export function useFleet() {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.fleet(userId),
    queryFn: async (): Promise<FleetShip[]> =>
      unwrap<FleetShip[]>(
        await supabase
          .from('fleet')
          .select('id, user_id, vehicle_uuid, name, recorded_build, created_at, position, group_label')
          .eq('user_id', userId)
          .order('position', { ascending: true, nullsFirst: false })
          .order('created_at'),
      ),
  });
}

export function useAddShip() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { vehicleUuid: string; name: string; recordedBuild: string }) => {
      unwrap(
        await supabase
          .from('fleet')
          .insert({
            user_id: userId,
            vehicle_uuid: input.vehicleUuid,
            name: input.name.trim(),
            recorded_build: input.recordedBuild,
          })
          .select('id'),
      );
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.fleet(userId) }),
  });
}

/** persist the dragged order: position = index over the whole fleet */
export function useReorderFleet() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (orderedIds: string[]) => {
      await Promise.all(
        orderedIds.map(async (id, i) => {
          unwrap(await supabase.from('fleet').update({ position: i }).eq('id', id).select('id'));
        }),
      );
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.fleet(userId) }),
  });
}

export function useRenameShip() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      unwrap(
        await supabase.from('fleet').update({ name: name.trim() }).eq('id', id).select('id'),
      );
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.fleet(userId) }),
  });
}

export function useRemoveShip() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      unwrap(await supabase.from('fleet').delete().eq('id', id).select('id'));
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.fleet(userId) }),
  });
}

// ---- loadout (027) ---------------------------------------------------

/** One port the user changed from stock: a Stash holding (linked) or a
 * loose catalog item. */
export interface FleetLoadoutRow {
  ship_id: string;
  /** "<port ordinal>" or "<port ordinal>/<item port ordinal>" (027b) */
  slot_key: string;
  /** null = the port is explicitly EMPTY (030); no row at all = stock */
  item_uuid: string | null;
  holding_id: number | null;
  quality: number | null;
  updated_at: string;
}

export function useLoadout(shipId: string | null) {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.fleetLoadout(userId, shipId ?? ''),
    enabled: shipId !== null,
    queryFn: async (): Promise<FleetLoadoutRow[]> =>
      unwrap<FleetLoadoutRow[]>(
        await supabase
          .from('fleet_loadout')
          .select('ship_id, slot_key, item_uuid, holding_id, quality, updated_at')
          .eq('ship_id', shipId)
          .order('slot_key'),
      ),
  });
}

/** every loadout row of the user's ships (RLS scopes it) — the card footers */
export function useFleetLoadouts() {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.fleetLoadout(userId, '*'),
    queryFn: async (): Promise<FleetLoadoutRow[]> =>
      unwrap<FleetLoadoutRow[]>(
        await supabase
          .from('fleet_loadout')
          .select('ship_id, slot_key, item_uuid, holding_id, quality, updated_at')
          .order('ship_id')
          .order('slot_key'),
      ),
  });
}

async function moveHolding(holdingId: number, quantity: number, locationUuid: string): Promise<number> {
  const { data, error } = await withChannel(
    supabase.rpc('move_holding', {
      p_holding_id: holdingId,
      p_quantity: quantity,
      p_location_uuid: locationUuid,
    }),
    { channel: 'equip' },
  );
  if (error) throw new Error(error.message);
  return Number(data);
}

/**
 * Equip a port. From Stash: one unit of the holding moves aboard
 * (`move_holding` → location = ship id) and the row links the aboard
 * holding. Loose: just the catalog item. A previously linked unit on
 * that port is moved back first when `previousDestination` says where.
 */
export function useEquipPort() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      shipId: string;
      slotKey: string;
      itemUuid: string;
      quality: number | null;
      /** the Stash holding to draw one unit from; omitted = loose */
      fromHoldingId?: number;
      /** the holding already sits on the ship — link it, move nothing */
      alreadyAboard?: boolean;
      /** put the hull's stock part back: the row goes away (030) */
      restoreStock?: boolean;
    }) => {
      if (input.restoreStock) {
        unwrap(
          await supabase
            .from('fleet_loadout')
            .delete()
            .eq('ship_id', input.shipId)
            .or(`slot_key.eq.${input.slotKey},slot_key.like.${input.slotKey}/%`)
            .select('ship_id'),
        );
        return;
      }
      let holdingId: number | null = null;
      if (input.fromHoldingId !== undefined) {
        holdingId = input.alreadyAboard
          ? input.fromHoldingId
          : await moveHolding(input.fromHoldingId, 1, input.shipId);
      }
      unwrap(
        await supabase
          .from('fleet_loadout')
          .upsert(
            {
              ship_id: input.shipId,
              slot_key: input.slotKey,
              item_uuid: input.itemUuid,
              holding_id: holdingId,
              quality: input.quality,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'ship_id,slot_key' },
          )
          .select('ship_id'),
      );
    },
    onSuccess: (_r, input) => {
      void qc.invalidateQueries({ queryKey: queryKeys.fleetLoadout(userId, input.shipId) });
      void qc.invalidateQueries({ queryKey: queryKeys.fleetLoadout(userId, '*') });
      if (input.fromHoldingId !== undefined) holdingsChanged(qc, userId);
    },
  });
}

/**
 * Unequip a port: a linked unit moves to `destination` (required then);
 * the row is removed either way — the port shows stock again.
 */
export function useUnequipPort() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      shipId: string;
      slotKey: string;
      holdingId: number | null;
      destination?: string;
    }) => {
      if (input.holdingId !== null) {
        if (!input.destination) throw new Error('pick where the part goes');
        await moveHolding(input.holdingId, 1, input.destination);
      }
      // module slots inside it go away (loose ones — linked modules
      // block the unequip in the UI); the port itself stays as an
      // explicitly EMPTY row (030) — the game does not refit stock
      unwrap(
        await supabase
          .from('fleet_loadout')
          .delete()
          .eq('ship_id', input.shipId)
          .like('slot_key', `${input.slotKey}/%`)
          .select('ship_id'),
      );
      unwrap(
        await supabase
          .from('fleet_loadout')
          .upsert(
            {
              ship_id: input.shipId,
              slot_key: input.slotKey,
              item_uuid: null,
              holding_id: null,
              quality: null,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'ship_id,slot_key' },
          )
          .select('ship_id'),
      );
    },
    onSuccess: (_r, input) => {
      void qc.invalidateQueries({ queryKey: queryKeys.fleetLoadout(userId, input.shipId) });
      void qc.invalidateQueries({ queryKey: queryKeys.fleetLoadout(userId, '*') });
      if (input.holdingId !== null) holdingsChanged(qc, userId);
    },
  });
}
