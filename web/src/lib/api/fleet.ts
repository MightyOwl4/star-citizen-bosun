/**
 * Fleet hooks (feature 013): the player's ships. A ship's id doubles
 * as a storage key — item entries aboard use holdings.location_uuid =
 * fleet.id — so removing a ship never deletes entries (they render as
 * "(unknown ship)" until re-homed).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { queryKeys } from '@/lib/query';
import { currentUserId } from '@/lib/session';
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
}

/** Custom name wins; the model name is the natural fallback. */
export function shipDisplayName(ship: FleetShip, vehicle: VehicleRow | undefined): string {
  return ship.name.trim() !== '' ? ship.name : (vehicle?.name ?? '(unknown ship)');
}

export function useFleet() {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.fleet(userId),
    queryFn: async (): Promise<FleetShip[]> =>
      unwrap<FleetShip[]>(
        await supabase
          .from('fleet')
          .select('id, user_id, vehicle_uuid, name, recorded_build, created_at')
          .eq('user_id', userId)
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
