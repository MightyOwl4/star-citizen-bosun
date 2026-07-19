/**
 * Trade hooks (feature 008): the ledger plus the stock side effects.
 * A sell draws from holdings at a location OR from a transit's cargo
 * (partial subtraction; a fully drained transit auto-completes). A buy
 * merges into holdings like add-holding, with the trade extras on top.
 * Deleting a trade removes only the record — stock is never undone.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { mergeCargoIntoHoldings, type Transit } from '@/lib/api/logistics';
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
            'id, user_id, direction, facility, peer_handle, location_uuid, transit_id, traded_at',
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

export type SellInput = TradeHead &
  (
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

export type BuyInput = TradeHead & {
  locationUuid: string;
  recordedBuild: string;
  lines: BuyLine[];
};

export function useRecordBuy() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: BuyInput) => {
      await insertTrade(
        userId,
        {
          direction: 'buy',
          facility: input.facility,
          peerHandle: input.peerHandle,
          location_uuid: input.locationUuid,
          transit_id: null,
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
          input.locationUuid,
        );
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.trades(userId) });
      qc.invalidateQueries({ queryKey: queryKeys.materials.holdings(userId) });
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
