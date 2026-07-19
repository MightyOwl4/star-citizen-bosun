/**
 * Trade hooks (feature 008): the ledger plus the stock side effects.
 * A sell draws from holdings at a location OR from a transit's cargo
 * (partial subtraction; a fully drained transit auto-completes). A buy
 * merges into holdings like add-holding, with the trade extras on top.
 * Deleting a trade removes only the record — stock is never undone.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import {
  createTransitWithCargo,
  mergeCargoIntoHoldings,
  type Transit,
} from '@/lib/api/logistics';
import { planHoldingDecrements, type TransitPick } from '@/lib/logistics';
import { lineAmount, planCargoDecrements, type CargoPick } from '@/lib/trade';
import { queryKeys } from '@/lib/query';
import { currentUserId } from '@/lib/session';
import type { TradeLineRow, TradeRow } from '@/types/trade';

function unwrap<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  if (result.data === null) throw new Error('empty response');
  return result.data;
}

export interface Trade extends TradeRow {
  lines: TradeLineRow[];
}

export function useTrades() {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.trades(userId),
    queryFn: async (): Promise<Trade[]> => {
      const trades = unwrap<TradeRow[]>(
        await supabase
          .from('trades')
          .select(
            'id, user_id, direction, facility, peer_handle, location_uuid, transit_id, recorded_build, traded_at',
          )
          .eq('user_id', userId)
          .order('traded_at', { ascending: false }),
      );
      if (trades.length === 0) return [];
      const lines = unwrap<TradeLineRow[]>(
        await supabase
          .from('trade_lines')
          .select(
            'id, trade_id, material_uuid, item_uuid, quality, quantity, unit, unit_price, amount',
          )
          .in('trade_id', trades.map((t) => t.id))
          .order('id'),
      );
      return trades.map((t) => ({
        ...t,
        lines: lines.filter((l) => l.trade_id === t.id),
      }));
    },
  });
}

interface TradeHead {
  facility: 'commodity' | 'uex' | 'discord';
  peerHandle: string;
}

async function insertTrade(
  userId: string,
  head: TradeHead & {
    direction: 'buy' | 'sell';
    location_uuid: string | null;
    transit_id: number | null;
    recorded_build: string;
  },
  lines: Array<Omit<TradeLineRow, 'id' | 'trade_id'>>,
): Promise<void> {
  const [created] = unwrap<Array<{ id: number }>>(
    await supabase
      .from('trades')
      .insert({
        user_id: userId,
        direction: head.direction,
        facility: head.facility,
        peer_handle: head.peerHandle,
        location_uuid: head.location_uuid,
        transit_id: head.transit_id,
        recorded_build: head.recorded_build,
      })
      .select('id'),
  );
  unwrap(
    await supabase
      .from('trade_lines')
      .insert(lines.map((l) => ({ ...l, trade_id: created.id })))
      .select('id'),
  );
}

export type PricedHoldingPick = TransitPick & { unitPrice: number };
export type PricedCargoPick = CargoPick & { unitPrice: number };

export type SellInput = TradeHead & { recordedBuild: string } & (
    | { source: 'location'; locationUuid: string; picks: PricedHoldingPick[] }
    | { source: 'transit'; transit: Transit; picks: PricedCargoPick[] }
  );

export function useRecordSell() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: SellInput) => {
      const lines =
        input.source === 'location'
          ? input.picks.map((p) => ({
              material_uuid: p.holding.material_uuid,
              item_uuid: p.holding.item_uuid,
              quality: p.holding.quality,
              quantity: p.take,
              unit: p.holding.unit,
              unit_price: p.unitPrice,
              amount: lineAmount(p.take, p.unitPrice),
            }))
          : input.picks.map((p) => ({
              material_uuid: p.cargo.material_uuid,
              item_uuid: p.cargo.item_uuid,
              quality: p.cargo.quality,
              quantity: p.take,
              unit: p.cargo.unit,
              unit_price: p.unitPrice,
              amount: lineAmount(p.take, p.unitPrice),
            }));
      await insertTrade(
        userId,
        {
          direction: 'sell',
          facility: input.facility,
          peerHandle: input.peerHandle,
          location_uuid: input.source === 'location' ? input.locationUuid : null,
          transit_id: input.source === 'transit' ? input.transit.id : null,
          recorded_build: input.recordedBuild,
        },
        lines,
      );

      if (input.source === 'location') {
        for (const d of planHoldingDecrements(input.picks)) {
          if (d.quantity === null) {
            unwrap(await supabase.from('holdings').delete().eq('id', d.id).select('id'));
          } else {
            unwrap(
              await supabase
                .from('holdings')
                .update({ quantity: d.quantity })
                .eq('id', d.id)
                .select('id'),
            );
          }
        }
      } else {
        for (const d of planCargoDecrements(input.picks)) {
          if (d.quantity === null) {
            unwrap(await supabase.from('transit_cargo').delete().eq('id', d.id).select('id'));
          } else {
            unwrap(
              await supabase
                .from('transit_cargo')
                .update({ quantity: d.quantity })
                .eq('id', d.id)
                .select('id'),
            );
          }
        }
        // a transit whose cargo fully drained through trades is done
        const remaining = unwrap<Array<{ id: number }>>(
          await supabase
            .from('transit_cargo')
            .select('id')
            .eq('transit_id', input.transit.id)
            .limit(1),
        );
        if (remaining.length === 0) {
          unwrap(
            await supabase
              .from('transits')
              .update({ status: 'completed', ended_at: new Date().toISOString() })
              .eq('id', input.transit.id)
              .select('id'),
          );
        }
      }
    },
    onSuccess: (_data, input) => {
      qc.invalidateQueries({ queryKey: queryKeys.trades(userId) });
      if (input.source === 'location') {
        qc.invalidateQueries({ queryKey: queryKeys.materials.holdings(userId) });
      } else {
        qc.invalidateQueries({ queryKey: queryKeys.transits(userId) });
      }
    },
  });
}

export interface BuyLine {
  material_uuid: string | null;
  item_uuid: string | null;
  quality: number | null;
  quantity: number;
  unit: 'scu' | 'count';
  unitPrice: number;
}

export type BuyDestination =
  | { kind: 'location'; locationUuid: string }
  | { kind: 'transit'; transitId: number }
  // UEX etiquette: buyer travels to the seller — bought goods often go
  // straight onto a haul that starts right there at the deal's door
  | {
      kind: 'newTransit';
      means: 'personal' | 'ship';
      carrier: string;
      originUuid: string;
      destinationUuid: string;
    };

export type BuyInput = TradeHead & {
  destination: BuyDestination;
  recordedBuild: string;
  lines: BuyLine[];
};

/** Read-merge-write a bought line into a transit's cargo. */
async function mergeIntoTransitCargo(
  transitId: number,
  line: BuyLine,
  recordedBuild: string,
): Promise<void> {
  let query = supabase
    .from('transit_cargo')
    .select('id, quantity')
    .eq('transit_id', transitId);
  query =
    line.material_uuid !== null
      ? query.eq('material_uuid', line.material_uuid)
      : query.eq('item_uuid', line.item_uuid);
  query = line.quality === null ? query.is('quality', null) : query.eq('quality', line.quality);
  const existing = unwrap<Array<{ id: number; quantity: number }>>(await query);
  if (existing[0]) {
    unwrap(
      await supabase
        .from('transit_cargo')
        .update({ quantity: Number(existing[0].quantity) + line.quantity })
        .eq('id', existing[0].id)
        .select('id'),
    );
  } else {
    unwrap(
      await supabase
        .from('transit_cargo')
        .insert({
          transit_id: transitId,
          material_uuid: line.material_uuid,
          item_uuid: line.item_uuid,
          quality: line.quality,
          quantity: line.quantity,
          unit: line.unit,
          recorded_build: recordedBuild,
        })
        .select('id'),
    );
  }
}

/**
 * Bought goods land in holdings at a location, or straight onto a
 * transit already underway (bought mid-haul, delivered at the end).
 */
export function useRecordBuy() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: BuyInput) => {
      const dest = input.destination;
      // a fresh haul starting at the deal's door gets created first,
      // carrying the bought goods as its initial cargo
      let transitId: number | null = dest.kind === 'transit' ? dest.transitId : null;
      if (dest.kind === 'newTransit') {
        transitId = await createTransitWithCargo(
          userId,
          {
            means: dest.means,
            carrier: dest.carrier,
            origin_uuid: dest.originUuid,
            destination_uuid: dest.destinationUuid,
          },
          input.lines.map((l) => ({
            material_uuid: l.material_uuid,
            item_uuid: l.item_uuid,
            quality: l.quality,
            quantity: l.quantity,
            unit: l.unit,
            recorded_build: input.recordedBuild,
          })),
        );
      }
      await insertTrade(
        userId,
        {
          direction: 'buy',
          facility: input.facility,
          peerHandle: input.peerHandle,
          // where the deal happened: the chosen location, or the new
          // haul's origin (that's the seller's door)
          location_uuid:
            dest.kind === 'location'
              ? dest.locationUuid
              : dest.kind === 'newTransit'
                ? dest.originUuid
                : null,
          transit_id: transitId,
          recorded_build: input.recordedBuild,
        },
        input.lines.map((l) => ({
          material_uuid: l.material_uuid,
          item_uuid: l.item_uuid,
          quality: l.quality,
          quantity: l.quantity,
          unit: l.unit,
          unit_price: l.unitPrice,
          amount: lineAmount(l.quantity, l.unitPrice),
        })),
      );
      for (const l of input.lines) {
        if (dest.kind === 'location') {
          await mergeCargoIntoHoldings(
            userId,
            {
              material_uuid: l.material_uuid,
              item_uuid: l.item_uuid,
              quality: l.quality,
              quantity: l.quantity,
              unit: l.unit,
              recorded_build: input.recordedBuild,
            },
            dest.locationUuid,
          );
        } else if (dest.kind === 'transit') {
          await mergeIntoTransitCargo(dest.transitId, l, input.recordedBuild);
        }
        // newTransit: the lines already rode in as the initial cargo
      }
    },
    onSuccess: (_data, input) => {
      qc.invalidateQueries({ queryKey: queryKeys.trades(userId) });
      if (input.destination.kind === 'location') {
        qc.invalidateQueries({ queryKey: queryKeys.materials.holdings(userId) });
      } else {
        qc.invalidateQueries({ queryKey: queryKeys.transits(userId) });
      }
    },
  });
}

/** Removes the record only — holdings/transits are never rolled back. */
export function useDeleteTrade() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (tradeId: number) => {
      const result = await supabase
        .from('trades')
        .delete()
        .eq('id', tradeId)
        .eq('user_id', userId);
      if (result.error) throw new Error(result.error.message);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.trades(userId) }),
  });
}
