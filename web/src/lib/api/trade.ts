/**
 * Trade hooks (feature 008): the ledger plus the stock side effects.
 * A sell draws from holdings at a location OR from a transit's cargo
 * (partial subtraction; a fully drained transit auto-completes). A buy
 * merges into holdings like add-holding, with the trade extras on top.
 * Deleting a trade removes only the record — stock is never undone.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { fetchAllPages } from '@/lib/api/paging';
import {
  createTransitWithCargo,
  mergeCargoIntoHoldings,
  type Transit,
} from '@/lib/api/logistics';
import { holdingsChanged } from '@/lib/api/holdingsMutations';
import { withChannel, tradeRef } from '@/lib/api/channel';
import type { BoxSpec } from '@/lib/boxes';
import type { TransitPick } from '@/lib/logistics';
import {
  bundleLine,
  isBundleLine,
  lineAmount,
  planCargoDecrements,
  recordSellPayload,
  type CargoPick,
} from '@/lib/trade';
import { round3 } from '@/lib/quantity';
import { queryKeys } from '@/lib/query';
import { currentUserId } from '@/lib/session';
import type { TradeLineBoxRow, TradeLineRow, TradeRow } from '@/types/trade';

function unwrap<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  if (result.data === null) throw new Error('empty response');
  return result.data;
}

/** a trade line with the boxes it handed over (043) — empty for buys,
 * for sells by quantity and for everything before 00083 */
export interface TradeLine extends TradeLineRow {
  boxes: BoxSpec[];
}

export interface Trade extends TradeRow {
  lines: TradeLine[];
}

export function useTrades(enabled = true) {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.trades(userId),
    enabled,
    queryFn: async (): Promise<Trade[]> => {
      const trades = await fetchAllPages<TradeRow>((from, to) =>
        supabase
          .from('trades')
          .select(
            'id, user_id, direction, facility, peer_handle, location_uuid, transit_id, recorded_build, traded_at, logbook_event_id, peer_ign',
          )
          .eq('user_id', userId)
          .order('traded_at', { ascending: false })
          .order('id', { ascending: false })
          .range(from, to),
      );
      if (trades.length === 0) return [];
      const lines = await fetchAllPages<TradeLineRow>((from, to) =>
        supabase
          .from('trade_lines')
          .select(
            'id, trade_id, material_uuid, item_uuid, quality, quantity, unit, unit_price, amount, set_name',
          )
          .in('trade_id', trades.map((t) => t.id))
          .order('id')
          .range(from, to),
      );
      const boxRows =
        lines.length === 0
          ? []
          : await fetchAllPages<TradeLineBoxRow>((from, to) =>
              supabase
                .from('trade_line_boxes')
                .select('id, line_id, capacity_scu, fill_scu, count')
                .in('line_id', lines.map((l) => l.id))
                .order('capacity_scu', { ascending: false })
                .order('id')
                .range(from, to),
            );
      const boxesOf = (lineId: number): BoxSpec[] =>
        boxRows
          .filter((b) => b.line_id === lineId)
          .map((b) => ({ capacity: Number(b.capacity_scu), fill: Number(b.fill_scu), count: b.count }));
      return trades.map((t) => ({
        ...t,
        lines: lines.filter((l) => l.trade_id === t.id).map((l) => ({ ...l, boxes: boxesOf(l.id) })),
      }));
    },
  });
}

interface TradeHead {
  facility: 'commodity' | 'uex' | 'discord' | 'direct';
  peerHandle: string;
  /** 058: recorded from a pending action — the trade remembers its
   * logbook event and carries the deal's own time, not the typing's */
  fromLogbook?: FromLogbook;
}

export interface FromLogbook {
  eventId: number;
  tradedAt: string;
  /** the other player's in-game name (a transfer between players) */
  peerIgn?: string;
}

/** Tie a freshly recorded trade to the logbook event it came from. */
async function tieToLogbook(tradeId: number, from: FromLogbook | undefined): Promise<void> {
  if (!from) return;
  unwrap(
    await supabase
      .from('trades')
      .update({
        logbook_event_id: from.eventId,
        traded_at: from.tradedAt,
        ...(from.peerIgn ? { peer_ign: from.peerIgn.slice(0, 80) } : {}),
      })
      .eq('id', tradeId)
      .select('id'),
  );
}

async function insertTrade(
  userId: string,
  head: TradeHead & {
    direction: 'buy' | 'sell' | 'donate';
    location_uuid: string | null;
    transit_id: number | null;
    recorded_build: string;
  },
  lines: Array<Omit<TradeLineRow, 'id' | 'trade_id' | 'set_name'>>,
): Promise<number> {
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
  return created.id;
}

/** unitPrice null = the pick rides in the bundle, unpriced (047) */
export type PricedHoldingPick = TransitPick & { unitPrice: number | null };
export type PricedCargoPick = CargoPick & { unitPrice: number | null };

export type SellInput = TradeHead & {
  recordedBuild: string;
  /** the bundle's money when any pick is unpriced (047); null otherwise.
   * On a donation: the money given, null when none was */
  bundleTotal: number | null;
  /** 068: given away, not sold — no line carries a price */
  donate?: boolean;
  /** 070: the picks in the bundle are exactly this many whole sets */
  bundleSet?: { name: string; count: number } | null;
} & (
    | { source: 'location'; locationUuid: string; picks: PricedHoldingPick[] }
    | { source: 'transit'; transit: Transit; picks: PricedCargoPick[] }
    /** 068: a donation of money alone — no goods, no place */
    | { source: 'money' }
  );

export function useRecordSell() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: SellInput) => {
      if (input.source === 'location' || input.source === 'money') {
        // record_sell (00083), one transaction: lines, their boxes and
        // the origin's shrink (by box when boxes were picked, by
        // quantity otherwise — the boxes go stale). A donation of
        // money alone (068) is the same call with no lines.
        const { data: soldId, error } = await supabase.rpc(
          'record_sell',
          recordSellPayload(
            {
              facility: input.facility,
              peerHandle: input.peerHandle,
              locationUuid: input.source === 'location' ? input.locationUuid : null,
              recordedBuild: input.recordedBuild,
              donate: input.donate,
            },
            input.source === 'location' ? input.picks : [],
            input.bundleTotal,
            input.source === 'location' ? (input.bundleSet ?? null) : null,
          ),
        );
        if (error) throw new Error(error.message);
        if (typeof soldId === 'number') await tieToLogbook(soldId, input.fromLogbook);
        return;
      }

      const lines: Array<Omit<TradeLineRow, 'id' | 'trade_id' | 'set_name'>> = input.picks.map((p) => ({
        material_uuid: p.cargo.material_uuid,
        item_uuid: p.cargo.item_uuid,
        quality: p.cargo.quality,
        quantity: p.take,
        unit: p.cargo.unit,
        unit_price: input.donate ? null : p.unitPrice,
        amount: input.donate || p.unitPrice === null ? null : lineAmount(p.take, p.unitPrice),
      }));
      // the bundle line carries what the unpriced picks left out (047);
      // on a donation, the money given when there was any (068)
      if (
        input.bundleTotal !== null &&
        (input.donate ? input.bundleTotal > 0 : input.picks.some((p) => p.unitPrice === null))
      ) {
        lines.push(bundleLine(input.bundleTotal));
      }
      const transitTradeId = await insertTrade(
        userId,
        {
          direction: input.donate ? 'donate' : 'sell',
          facility: input.facility,
          peerHandle: input.peerHandle,
          location_uuid: null,
          transit_id: input.transit.id,
          recorded_build: input.recordedBuild,
        },
        lines,
      );
      await tieToLogbook(transitTradeId, input.fromLogbook);

      {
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
            // 043: a partial sell by quantity off a cargo that carried
            // boxes — which boxes left is unknown now, so the cargo's
            // box rows go (a cargo has no "stale"; absence is honest)
            const carried = input.transit.cargo.find((c) => c.id === d.id)?.boxes ?? [];
            if (carried.length > 0) {
              const r = await supabase.from('transit_cargo_boxes').delete().eq('cargo_id', d.id);
              if (r.error) throw new Error(r.error.message);
            }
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
        holdingsChanged(qc, userId);
        void qc.invalidateQueries({ queryKey: queryKeys.materials.boxes(userId) });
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
      const tradeId = await insertTrade(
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
      await tieToLogbook(tradeId, input.fromLogbook);
      for (const l of input.lines) {
        if (dest.kind === 'location') {
          await mergeCargoIntoHoldings(
            {
              material_uuid: l.material_uuid,
              item_uuid: l.item_uuid,
              quality: l.quality,
              quantity: l.quantity,
              unit: l.unit,
              recorded_build: input.recordedBuild,
            },
            dest.locationUuid,
            tradeRef(tradeId),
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
        holdingsChanged(qc, userId);
      } else {
        qc.invalidateQueries({ queryKey: queryKeys.transits(userId) });
      }
    },
  });
}

/**
 * 058: a sale the logbook saw whose goods are not in Materials (never
 * entered, or already gone). The record only — no stock is touched.
 */
export interface TradeOnlyInput {
  locationUuid: string | null;
  materialUuid: string;
  quality: number | null;
  scu: number;
  unitPrice: number;
  recordedBuild: string;
  fromLogbook: FromLogbook;
}

export function useRecordSellOnly() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: TradeOnlyInput) => {
      const id = await insertTrade(
        userId,
        {
          direction: 'sell',
          facility: 'commodity',
          peerHandle: '',
          location_uuid: input.locationUuid,
          transit_id: null,
          recorded_build: input.recordedBuild,
        },
        [
          {
            material_uuid: input.materialUuid,
            item_uuid: null,
            quality: input.quality,
            quantity: round3(input.scu),
            unit: 'scu',
            unit_price: input.unitPrice,
            amount: lineAmount(input.scu, input.unitPrice),
          },
        ],
      );
      await tieToLogbook(id, input.fromLogbook);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.trades(userId) }),
  });
}

/**
 * Delete a trade record — optionally rolling its stock effects back
 * (user rule: rollback should be an OPTION, not silent). The inverse
 * is exact or refused: if the stock has since moved (holding drained
 * below the line, transit no longer underway), the delete aborts with
 * a message instead of inventing inventory.
 */
export function useDeleteTrade() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ trade, rollback }: { trade: Trade; rollback: boolean }) => {
      if (rollback) {
        for (const l of trade.lines) {
          if (isBundleLine(l)) continue; // money only, no stock (047)
          if (trade.direction === 'buy') {
            await removeStock(userId, trade, l);
          } else {
            await returnStock(trade, l);
          }
        }
      }
      const result = await supabase
        .from('trades')
        .delete()
        .eq('id', trade.id)
        .eq('user_id', userId);
      if (result.error) throw new Error(result.error.message);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.trades(userId) });
      holdingsChanged(qc, userId);
      qc.invalidateQueries({ queryKey: queryKeys.transits(userId) });
    },
  });
}

/** Inverse of a BUY line: take the bought quantity back OUT. */
async function removeStock(userId: string, trade: Trade, l: TradeLineRow): Promise<void> {
  if (trade.transit_id !== null) {
    // bought into a transit, an existing one or one the buy started
    // (that one also names the place of purchase, but the goods never
    // lay there — 069) — must still be underway
    await decrementRows(
      'transit_cargo',
      await matchTransitCargo(trade.transit_id, l),
      l,
      'the transit no longer carries this cargo — roll back manually',
      trade.id,
    );
    return;
  }
  if (trade.location_uuid === null) {
    throw new Error('no original location on record — roll back manually');
  }
  let query = supabase
    .from('holdings')
    .select('id, quantity')
    .eq('user_id', userId)
    .eq('location_uuid', trade.location_uuid);
  query =
    l.material_uuid !== null
      ? query.eq('material_uuid', l.material_uuid)
      : query.eq('item_uuid', l.item_uuid);
  query = l.quality === null ? query.is('quality', null) : query.eq('quality', l.quality);
  const rows = unwrap<Array<{ id: number; quantity: number }>>(await query);
  await decrementRows(
    'holdings',
    rows,
    l,
    'the stock has moved from the original location — roll back manually',
    trade.id,
  );
}

async function matchTransitCargo(
  transitId: number,
  l: TradeLineRow,
): Promise<Array<{ id: number; quantity: number }>> {
  const t = unwrap<Array<{ status: string }>>(
    await supabase.from('transits').select('status').eq('id', transitId),
  );
  if (t[0]?.status !== 'in_transit') {
    throw new Error('the transit already ended — roll back manually');
  }
  let query = supabase
    .from('transit_cargo')
    .select('id, quantity')
    .eq('transit_id', transitId);
  query =
    l.material_uuid !== null
      ? query.eq('material_uuid', l.material_uuid)
      : query.eq('item_uuid', l.item_uuid);
  query = l.quality === null ? query.is('quality', null) : query.eq('quality', l.quality);
  return unwrap<Array<{ id: number; quantity: number }>>(await query);
}

async function decrementRows(
  table: 'holdings' | 'transit_cargo',
  rows: Array<{ id: number; quantity: number }>,
  l: TradeLineRow,
  movedMessage: string,
  tradeId: number,
): Promise<void> {
  const have = rows.reduce((acc, r) => acc + Number(r.quantity), 0);
  const need = Number(l.quantity);
  if (have + 1e-9 < need) throw new Error(movedMessage);
  const row = rows[0];
  const rest = round3(Number(row.quantity) - need);
  const ctx = tradeRef(tradeId);
  if (rest > 0) {
    unwrap(
      await withChannel(supabase.from(table).update({ quantity: rest }).eq('id', row.id).select('id'), ctx),
    );
  } else {
    unwrap(await withChannel(supabase.from(table).delete().eq('id', row.id).select('id'), ctx));
  }
}

/** Inverse of a SELL line: put the sold quantity back where it was. */
async function returnStock(trade: Trade, l: TradeLineRow): Promise<void> {
  const draft = {
    material_uuid: l.material_uuid,
    item_uuid: l.item_uuid,
    quality: l.quality,
    quantity: Number(l.quantity),
    unit: l.unit,
    recorded_build: trade.recorded_build,
  };
  if (trade.transit_id !== null) {
    // sold off a transit — return to its cargo if still underway
    const rows = await matchTransitCargo(trade.transit_id, l);
    if (rows[0]) {
      unwrap(
        await supabase
          .from('transit_cargo')
          .update({ quantity: Number(rows[0].quantity) + draft.quantity })
          .eq('id', rows[0].id)
          .select('id'),
      );
    } else {
      unwrap(
        await supabase
          .from('transit_cargo')
          .insert({ transit_id: trade.transit_id, ...draft })
          .select('id'),
      );
    }
    return;
  }
  if (trade.location_uuid === null) {
    throw new Error('no original location on record — roll back manually');
  }
  await mergeCargoIntoHoldings(draft, trade.location_uuid, tradeRef(trade.id));
}
