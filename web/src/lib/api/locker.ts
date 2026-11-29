/**
 * Locker hooks (035): the worn loadout and named kits. The worn
 * loadout is the locker_kits row with location_uuid NULL — created on
 * first equip — and its id doubles as the holdings location for worn
 * units, exactly the way a ship's id does for parts aboard. Kit swaps
 * (stow_worn / equip_kit) run server-side so a swap of a dozen
 * holdings can never half-fail.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { withChannel } from '@/lib/api/channel';
import { holdingsChanged, moveHolding } from '@/lib/api/holdingsMutations';
import { queryKeys } from '@/lib/query';
import { currentUserId } from '@/lib/session';
import type { EquipStep, StowRow } from '@/lib/kits';
import type { LockerSlotRow } from '@/lib/locker';

function unwrap<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  if (result.data === null) throw new Error('empty response');
  return result.data;
}

export interface LockerKitRow {
  id: string;
  user_id: string;
  /** null = the WORN loadout; else the storage location it sits at */
  location_uuid: string | null;
  name: string;
  created_at: string;
  updated_at: string;
}

export function wornKitOf(kits: readonly LockerKitRow[]): LockerKitRow | null {
  return kits.find((k) => k.location_uuid === null) ?? null;
}

export function useLockerKits() {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.locker.kits(userId),
    queryFn: async (): Promise<LockerKitRow[]> =>
      unwrap<LockerKitRow[]>(
        await supabase
          .from('locker_kits')
          .select('id, user_id, location_uuid, name, created_at, updated_at')
          .eq('user_id', userId)
          .order('created_at'),
      ),
  });
}

/** every kit's rows in one read (RLS-scoped) — the page slices worn
 * rows out and the guards union these with the fleet loadouts */
export function useLockerSlots() {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.locker.slots(userId),
    queryFn: async (): Promise<LockerSlotRow[]> =>
      unwrap<LockerSlotRow[]>(
        await supabase
          .from('locker_slots')
          .select('kit_id, slot_key, item_uuid, holding_id, quality, from_stash, updated_at')
          .order('kit_id')
          .order('slot_key'),
      ),
  });
}

/** the worn kit's id, creating the header on first use; the partial
 * unique index makes the create race-safe — on conflict, re-select */
async function ensureWornKit(userId: string): Promise<string> {
  const existing = unwrap<{ id: string }[]>(
    await supabase.from('locker_kits').select('id').eq('user_id', userId).is('location_uuid', null),
  );
  if (existing[0]) return existing[0].id;
  const inserted = await supabase
    .from('locker_kits')
    .insert({ user_id: userId, location_uuid: null, name: '' })
    .select('id');
  if (inserted.error) {
    if (inserted.error.code === '23505') {
      const again = unwrap<{ id: string }[]>(
        await supabase.from('locker_kits').select('id').eq('user_id', userId).is('location_uuid', null),
      );
      if (again[0]) return again[0].id;
    }
    throw new Error(inserted.error.message);
  }
  return inserted.data![0].id;
}

/**
 * Equip a gear slot on the worn loadout. From Stash: one unit moves
 * onto the worn kit id and the row links it. Loose: just the catalog
 * item. Children of the slot are dropped first — swapping a torso
 * must not leave its old mounts' rows dangling under the new piece.
 */
export function useEquipGearSlot() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      slotKey: string;
      itemUuid: string;
      quality: number | null;
      /** the Stash holding to draw one unit from; omitted = loose */
      fromHoldingId?: number;
      /** the unit already sits at worn — link it, move nothing */
      alreadyWorn?: boolean;
    }) => {
      const wornId = await ensureWornKit(userId);
      let holdingId: number | null = null;
      if (input.fromHoldingId !== undefined) {
        holdingId = input.alreadyWorn
          ? input.fromHoldingId
          : await moveHolding(input.fromHoldingId, 1, wornId);
      }
      unwrap(
        await supabase
          .from('locker_slots')
          .delete()
          .eq('kit_id', wornId)
          .like('slot_key', `${input.slotKey}/%`)
          .select('kit_id'),
      );
      unwrap(
        await supabase
          .from('locker_slots')
          .upsert(
            {
              kit_id: wornId,
              slot_key: input.slotKey,
              item_uuid: input.itemUuid,
              holding_id: holdingId,
              quality: input.quality,
              from_stash: holdingId !== null,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'kit_id,slot_key' },
          )
          .select('kit_id'),
      );
    },
    onSuccess: (_r, input) => {
      void qc.invalidateQueries({ queryKey: queryKeys.locker.kits(userId) });
      void qc.invalidateQueries({ queryKey: queryKeys.locker.slots(userId) });
      if (input.fromHoldingId !== undefined) holdingsChanged(qc, userId);
    },
  });
}

/**
 * Unequip a gear slot: a linked unit moves to `destination` (required
 * then); the row AND its children go away — gear has no empty rows,
 * an absent row IS the empty slot.
 */
export function useUnequipGearSlot() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      wornKitId: string;
      slotKey: string;
      holdingId: number | null;
      destination?: string;
    }) => {
      if (input.holdingId !== null) {
        if (!input.destination) throw new Error('pick where the piece goes');
        await moveHolding(input.holdingId, 1, input.destination);
      }
      // idempotent against the trigger: a fully consumed holding
      // already dropped its rows server-side
      unwrap(
        await supabase
          .from('locker_slots')
          .delete()
          .eq('kit_id', input.wornKitId)
          .or(`slot_key.eq.${input.slotKey},slot_key.like.${input.slotKey}/%`)
          .select('kit_id'),
      );
    },
    onSuccess: (_r, input) => {
      void qc.invalidateQueries({ queryKey: queryKeys.locker.slots(userId) });
      if (input.holdingId !== null) holdingsChanged(qc, userId);
    },
  });
}

export function useCreateKit() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { name: string; locationUuid: string }): Promise<string> =>
      unwrap<{ id: string }[]>(
        await supabase
          .from('locker_kits')
          .insert({ user_id: userId, location_uuid: input.locationUuid, name: input.name.trim() })
          .select('id'),
      )[0].id,
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.locker.kits(userId) }),
  });
}

export function useRenameKit() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      unwrap(
        await supabase
          .from('locker_kits')
          .update({ name: name.trim(), updated_at: new Date().toISOString() })
          .eq('id', id)
          .select('id'),
      );
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.locker.kits(userId) }),
  });
}

/** the kit's slot links go with it; the holdings stay where they are */
export function useDeleteKit() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      unwrap(await supabase.from('locker_kits').delete().eq('id', id).select('id'));
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.locker.kits(userId) });
      void qc.invalidateQueries({ queryKey: queryKeys.locker.slots(userId) });
    },
  });
}

async function kitRpc<T>(
  fn: 'stow_worn' | 'equip_kit',
  args: Record<string, unknown>,
): Promise<T> {
  const { data, error } = await withChannel(supabase.rpc(fn, args), { channel: 'equip' });
  if (error) throw new Error(error.message);
  return data as T;
}

export interface StowReceipt {
  stowed: number;
}

/**
 * Worn → a kit, in part (046): the picked worn rows move in under
 * their point keys — linked units land at the kit's location, a line
 * the kit already lists at that point is replaced. The kit need not
 * be empty.
 */
export function useStowWorn() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { kitId: string; rows: StowRow[] }) =>
      kitRpc<StowReceipt>('stow_worn', { p_kit_id: input.kitId, p_rows: input.rows }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.locker.kits(userId) });
      void qc.invalidateQueries({ queryKey: queryKeys.locker.slots(userId) });
      holdingsChanged(qc, userId);
    },
  });
}

export interface EquipReceipt {
  stripped: number;
  rehomed: number;
  dressed: number;
}

/**
 * A kit → worn, by the steps `equipPlan` computed: displaced worn
 * pieces land loose at the kit's location, swapped armor hands its
 * gear to the incoming piece, the kit's lines dress their points.
 * The kit's own rows stay — it is a recipe, not a box.
 */
export function useEquipKit() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { kitId: string; steps: EquipStep[] }) =>
      kitRpc<EquipReceipt>('equip_kit', { p_kit_id: input.kitId, p_steps: input.steps }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.locker.kits(userId) });
      void qc.invalidateQueries({ queryKey: queryKeys.locker.slots(userId) });
      holdingsChanged(qc, userId);
    },
  });
}
