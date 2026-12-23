/**
 * Sell/Buy dialog (feature 008). Sell draws from a validated stock
 * source — holdings at a location or an active transit's cargo — with
 * partial takes; unit prices prefill from the synced market data. Buy
 * is add-holding (strictly validated subject/quality) plus the trade
 * extras. Everything lands in the trade log.
 *
 * 033: both directions cover the whole inventory. The storage-kind
 * switch + name filter narrow the sell stock (entered takes pin above
 * the list); the buy pickers' pool follows the switch — crafting
 * materials, flat-q0 commodities, items at the fixed q500 loot/shop
 * convention (crafted-quality buys are parked). initialMode null
 * renders the Buy-or-Sell chooser (shelf entry points).
 */
import { useEffect, useMemo, useState } from 'react';
import { SetPicks } from '@/components/SetPicks/SetPicks';
import { useStashSets } from '@/lib/api/stashSets';
import { wholeSetsOf } from '@/lib/stashSets';
import { Autocomplete } from '@/components/Autocomplete/Autocomplete';
import { BoxPicker } from '@/components/BoxSelector/BoxSelector';
import { LocationPicker } from '@/components/LocationPicker/LocationPicker';
import type { BoxesByHolding } from '@/lib/api/boxes';
import { isStale, sumBoxes, toSpec, type BoxSpec } from '@/lib/boxes';
import { wholeBoxTake } from '@/lib/freeOf';
import { Segmented } from '@/components/Segmented/Segmented';
import { formatAuec, parseAuec } from '@/lib/auec';
import { type Transit } from '@/lib/api/logistics';
import {
  useRecordBuy,
  useRecordSell,
  type BuyLine,
  type PricedCargoPick,
  type PricedHoldingPick,
} from '@/lib/api/trade';
import { displayMaterialName } from '@/lib/elementCodes';
import { fuzzyFilter, fuzzyScore, WORD_START_SCORE } from '@/lib/fuzzy';
import {
  buildKindContext,
  holdingKindOf,
  materialKindOf,
  KIND_LABEL,
  KINDS,
  type HoldingKind,
} from '@/lib/holdingKind';
import { pickValid } from '@/lib/logistics';
import { tradableItems } from '@/lib/stash';
import { formatQty } from '@/lib/quantity';
import { freeQualityValid } from '@/lib/quality';
import { makeQualityChoicesFor } from '@/lib/specialTiers';
import { cargoPickValid, resolveSellPrice, type PriceBook } from '@/lib/trade';
import { HINT_WORDS, sellSeed } from '@/lib/pendingActions';
import { SellOnly } from './TradeSellOnly';
import type { HoldingRow, QualityTierRow, TransitCargoRow } from '@/types/materials';
import type { ItemRow, LocationRow, MaterialRow } from '@/types/crafting';
import styles from './TradeDialog.module.scss';

type Facility = 'commodity' | 'uex' | 'discord';

const MEANS_LABEL = { personal: 'personal', ship: 'ship' } as const;

/**
 * 058: a commodity trade the logbook saw, to seed the form with. Only
 * initial values — every field stays the player's to change.
 */
export interface TradePrefill {
  /** a commodity terminal deal, or aUEC moved between players */
  kind: 'commodity' | 'player';
  mode: 'sell' | 'buy';
  /** 068: money sent that was a gift — opens as a donation, the
   * amount as the money given */
  donate?: boolean;
  eventId: number;
  /** the deal's own time (the game's stamp) */
  at: string;
  /** commodity only: a transfer says nothing of what was traded */
  materialUuid: string | null;
  scu: number | null;
  /** aUEC per SCU */
  unitPrice: number | null;
  /** the deal's money: the terminal's total, or the amount transferred */
  total: number;
  /** player only: the other player's in-game name */
  counterparty: string | null;
  /** player only: how many transfers paid the deal (the game caps one) */
  parts?: number;
  /** the terminal's place, when its code is tied to a location */
  locationUuid: string | null;
  /** the place in words, tied or not */
  placeLabel: string;
}

export function TradeDialog({
  initialMode,
  initialDonate = false,
  initialKind = null,
  holdings,
  transits,
  storageLocations,
  locationsByUuid,
  materials,
  resources,
  commodityMaterials,
  pieceUuids,
  materialsByUuid,
  itemsByUuid,
  commodityByItem,
  allTiers,
  book,
  recordedBuild,
  boxes,
  prefill = null,
  onClose,
}: {
  /** 058: opened from a pending action */
  prefill?: TradePrefill | null;
  /** null opens the Buy-or-Sell chooser (the shelf entry points) */
  initialMode: 'sell' | 'buy' | null;
  /** 068: open as a donation — the sell form with no prices */
  initialDonate?: boolean;
  /** box rows per holding (042): a boxed, non-stale row offers the box
   * icon and sells BY BOX (043) */
  boxes?: BoxesByHolding;
  /** the storage section the dialog was opened from preselects the kind switch */
  initialKind?: HoldingKind | null;
  holdings: HoldingRow[];
  transits: Transit[];
  storageLocations: LocationRow[];
  locationsByUuid: Map<string, LocationRow>;
  /** full catalog — feeds the raw→refined tier links */
  materials: MaterialRow[];
  /** the curated buy universe (one row per manageable form) */
  resources: MaterialRow[];
  /** the Commodities shelf's pool — flat q0 goods (033) */
  commodityMaterials: MaterialRow[];
  /** commodity uuids whose quantity means pieces, not SCU */
  pieceUuids: Set<string>;
  materialsByUuid: Map<string, MaterialRow>;
  itemsByUuid: Map<string, ItemRow>;
  commodityByItem: Map<string, string>;
  allTiers: QualityTierRow[];
  book: PriceBook;
  recordedBuild: string;
  onClose: () => void;
}) {
  const sell = useRecordSell();
  const buy = useRecordBuy();
  // 058: what the logbook knows, worked out once against the stock
  const fromTerminal =
    prefill !== null &&
    prefill.kind === 'commodity' &&
    prefill.materialUuid !== null &&
    prefill.scu !== null &&
    prefill.unitPrice !== null
      ? { ...prefill, materialUuid: prefill.materialUuid, scu: prefill.scu, unitPrice: prefill.unitPrice }
      : null;
  const fromPlayer = prefill !== null && prefill.kind === 'player' ? prefill : null;
  const [seed] = useState(() =>
    fromTerminal?.mode === 'sell' ? sellSeed(fromTerminal, holdings, fromTerminal.locationUuid) : null,
  );
  const fromLogbook = prefill
    ? {
        fromLogbook: {
          eventId: prefill.eventId,
          tradedAt: prefill.at,
          ...(fromPlayer?.counterparty ? { peerIgn: fromPlayer.counterparty } : {}),
        },
      }
    : {};
  const prefillName = fromTerminal
    ? displayMaterialName(materialsByUuid.get(fromTerminal.materialUuid)?.name ?? 'an unknown material')
    : '';
  // 068: a donation is the sell form without prices — stock leaves the
  // same way; what money was given rides where a bundle's total does
  const [donate, setDonate] = useState(initialDonate || prefill?.donate === true);
  const [mode, setMode] = useState<'sell' | 'buy' | null>(donate ? 'sell' : initialMode);
  // a deal between players opens on UEX: its usernames are most often the IGN
  const [facility, setFacility] = useState<Facility>(donate ? 'discord' : fromPlayer ? 'uex' : 'commodity');
  const [peer, setPeer] = useState('');
  // UEX: a handle left empty is the in-game name; Discord: it is not.
  // A gift went to that player, whatever they are called elsewhere
  const peerOut = (): string =>
    peer.trim() || ((facility === 'uex' || donate) && fromPlayer?.counterparty ? fromPlayer.counterparty : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // ---- sell state ---------------------------------------------------
  const [source, setSource] = useState<'location' | 'transit'>('location');
  const [location, setLocation] = useState<LocationRow | null>(() =>
    seed?.locationUuid
      ? (locationsByUuid.get(seed.locationUuid) ?? null)
      : fromPlayer?.mode === 'sell' && fromPlayer.locationUuid
        ? (locationsByUuid.get(fromPlayer.locationUuid) ?? null)
        : null,
  );
  const [transitId, setTransitId] = useState<number | null>(null);
  /** per source-row id: { take, price } as typed */
  const [takes, setTakes] = useState<Record<number, { take: string; price: string }>>(() =>
    fromTerminal && seed?.holdingId != null
      ? { [seed.holdingId]: { take: formatQty(fromTerminal.scu), price: String(Math.round(fromTerminal.unitPrice)) } }
      : {},
  );
  /** 047: one price for the lot — picked lines may go unpriced, the
   * bundle total carries their money; never for kiosk sells */
  const [bundle, setBundle] = useState(donate);
  const [bundleTotal, setBundleTotal] = useState(
    donate && fromPlayer ? String(Math.round(fromPlayer.total)) : '',
  );
  /** holding id → the boxes chosen to leave (043: the row sells "by box") */
  const [byBox, setByBox] = useState<Record<number, BoxSpec[]>>({});
  // a location row's boxes when they can be picked: SCU, known, not stale
  const pickable = (rowId: number): BoxSpec[] | null => {
    if (source !== 'location') return null;
    const h = holdings.find((x) => x.id === rowId);
    if (!h || h.unit !== 'scu') return null;
    const rows = boxes?.get(h.id);
    if (!rows || rows.length === 0) return null;
    const specs = rows.map(toSpec);
    return isStale(Number(h.quantity), specs) ? null : specs;
  };
  // a typed take that is whole boxes (3 on 1 SCU boxes) is by box; one
  // that is not (2.5) is by quantity and leaves the boxes stale
  const adoptBoxes = (rowId: number, take: string) =>
    setByBox((bb) => {
      const specs = pickable(rowId);
      const match = specs ? wholeBoxTake(specs, Number(take)) : null;
      const next = { ...bb };
      if (match) next[rowId] = match;
      else delete next[rowId];
      return next;
    });

  // a seeded take that is whole boxes leaves by box, like a typed one
  useEffect(() => {
    if (fromTerminal && seed?.holdingId != null) adoptBoxes(seed.holdingId, formatQty(fromTerminal.scu));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const activeTransits = transits.filter((t) => t.status === 'in_transit');
  const transit = activeTransits.find((t) => t.id === transitId) ?? null;

  const subjectName = (materialUuid: string | null, itemUuid: string | null): string =>
    materialUuid
      ? displayMaterialName(materialsByUuid.get(materialUuid)?.name ?? '(unknown)')
      : (itemsByUuid.get(itemUuid ?? '')?.name ?? '(unknown)');

  const priceUuids = (materialUuid: string | null, itemUuid: string | null): string[] =>
    materialUuid
      ? [materialUuid]
      : [itemUuid!, ...(commodityByItem.has(itemUuid!) ? [commodityByItem.get(itemUuid!)!] : [])];

  // 033: the storage-kind switch + name filter, shared by both modes
  const [kind, setKind] = useState<HoldingKind | null>(initialKind);
  const [nameQuery, setNameQuery] = useState(() => (fromTerminal?.mode === 'sell' ? prefillName : ''));
  const kindCtx = useMemo(
    () => buildKindContext(materialsByUuid.values(), itemsByUuid.values()),
    [materialsByUuid, itemsByUuid],
  );

  // Kiosk sells record a PER-SCU price: the kiosk's on-screen total is
  // untrustworthy — it sums only one of the box-size stacks (game bug,
  // confirmed 2026-07-21: a 250k riccite transaction displayed 12k).
  // The per-SCU figure on screen IS correct, so line totals compute
  // from it. UEX/Discord deals keep negotiated line totals.
  const perScu = mode === 'sell' && facility === 'commodity';

  const prefillPrice = (
    materialUuid: string | null,
    itemUuid: string | null,
    quality: number | null,
    take: number,
  ): string => {
    // a bundle takes no guesses: a line's price is typed or it is
    // in the bundle (047)
    if (bundle) return '';
    // 058: money that moved between players goes on the first line
    // that gets a quantity — the deal's total, as transferred
    if (fromPlayer && !perScu && !Object.values(takes).some((t) => t.price !== '')) {
      return String(Math.round(fromPlayer.total));
    }
    // kiosk deals track the terminal economy; player deals land near
    // the UEX player-market bracket averages
    const p = resolveSellPrice(
      book,
      priceUuids(materialUuid, itemUuid),
      quality,
      facility === 'commodity' ? 'terminal' : 'market',
    );
    if (p.unitPrice === null) return '';
    if (perScu) return String(Math.round(p.unitPrice));
    // compact prefill ("2.4M") — a market ESTIMATE of the line total;
    // the operator overwrites it with what the deal actually settled
    // at (player-market demand saturation makes big dumps pay under list)
    return take > 0 ? formatAuec(Math.round(p.unitPrice * take)) : '';
  };

  const sellRows: Array<{
    id: number;
    materialUuid: string | null;
    itemUuid: string | null;
    quality: number | null;
    available: number;
    unit: 'scu' | 'count';
  }> = useMemo(() => {
    const rows =
      source === 'location'
        ? location
          ? holdings
              .filter((h) => h.location_uuid === location.uuid)
              .map((h) => ({
                id: h.id,
                materialUuid: h.material_uuid,
                itemUuid: h.item_uuid,
                quality: h.quality,
                available: Number(h.quantity),
                unit: h.unit,
              }))
          : []
        : (transit?.cargo ?? []).map((c) => ({
            id: c.id,
            materialUuid: c.material_uuid,
            itemUuid: c.item_uuid,
            quality: c.quality,
            available: Number(c.quantity),
            unit: c.unit,
          }));
    // name A→Z, then quality ascending (unspecified first)
    return rows.sort(
      (a, b) =>
        subjectName(a.materialUuid, a.itemUuid).localeCompare(
          subjectName(b.materialUuid, b.itemUuid),
        ) || (a.quality ?? -1) - (b.quality ?? -1),
    );
  }, [source, location, transit, holdings]); // eslint-disable-line react-hooks/exhaustive-deps

  const sellMatches = (r: (typeof sellRows)[number]): boolean =>
    (kind === null ||
      holdingKindOf(
        { material_uuid: r.materialUuid, item_uuid: r.itemUuid, quality: r.quality },
        kindCtx,
      ) === kind) &&
    (nameQuery.trim() === '' ||
      fuzzyScore(nameQuery, subjectName(r.materialUuid, r.itemUuid)) >= WORD_START_SCORE);
  const sellVisible = sellRows.filter(sellMatches);
  // a row with a take entered never leaves the screen — pinned above
  // the list when a filter would hide it (it submits either way:
  // sellPicks reads takes over the FULL row set)
  const sellPinned = sellRows.filter((r) => (takes[r.id]?.take ?? '') !== '' && !sellMatches(r));

  const sellPicks = useMemo(
    () =>
      sellRows
        .filter((r) => (takes[r.id]?.take ?? '') !== '')
        .map((r) => {
          const take = Number(takes[r.id].take);
          const parsed = parseAuec(takes[r.id].price);
          return {
            row: r,
            take,
            // per-SCU entry: the parsed value is the unit price and the
            // line total computes; otherwise it IS the line total
            unit: perScu ? parsed : null,
            total: perScu
              ? parsed !== null && take > 0
                ? Math.round(parsed * take)
                : null
              : parsed,
            priceRaw: takes[r.id].price,
          };
        }),
    [sellRows, takes, perScu],
  );
  // in a bundle an empty price is "in the bundle", a typed one must
  // parse; otherwise every picked line needs its price (047)
  const sellInvalid = sellPicks.filter(
    (p) =>
      !(p.take > 0 && p.take <= p.row.available + 0.005) ||
      (p.total === null && (!bundle || p.priceRaw.trim() !== '')),
  ).length;
  // a donation's money is optional: asked for only once something is typed
  const bundleNeeded = donate
    ? bundleTotal.trim() !== ''
    : bundle && sellPicks.some((p) => p.priceRaw.trim() === '');
  const bundleParsed = parseAuec(bundleTotal);
  const bundleBad = bundleNeeded && bundleParsed === null;
  const sellTotal =
    sellPicks.reduce((acc, p) => acc + (p.total ?? 0), 0) +
    (bundleNeeded ? (bundleParsed ?? 0) : 0);

  // fill one row with its FULL (display-rounded — no 3.639999) amount;
  // typed prices survive, empty ones get the market estimate
  const fillRow = (r: (typeof sellRows)[number]) => {
    setTakes((ts) => {
      const prev = ts[r.id] ?? { take: '', price: '' };
      return {
        ...ts,
        [r.id]: {
          take: formatQty(r.available),
          price:
            prev.price !== ''
              ? prev.price
              : prefillPrice(r.materialUuid, r.itemUuid, r.quality, r.available),
        },
      };
    });
    // the full amount of a boxed row is every box: by box. A PARTIAL
    // row's boxes describe less than the row (043 v2) — sending them with
    // the whole quantity is refused by take_from_holding ("the boxes hold
    // 7.100, not 12.510", BOSUN-K), so that take goes by quantity.
    adoptBoxes(r.id, String(r.available));
  };

  // the kiosk dump-everything move (fills the FILTERED view)
  const sellAll = () => sellVisible.forEach(fillRow);

  // a donation may be money alone: then no stock, and no place to pick
  const moneyOnly = donate && sellPicks.length === 0 && (bundleParsed ?? 0) > 0;
  const canSell =
    (sellPicks.length > 0 || moneyOnly) &&
    sellInvalid === 0 &&
    !bundleBad &&
    (moneyOnly || (source === 'location' ? location !== null : transit !== null)) &&
    !busy;
  // why the button is disabled — the form has no mandatory-field marks
  const sellWhy = busy || moneyOnly
    ? null
    : donate && sellPicks.length === 0
      ? 'fill a quantity on a row, or type the money given'
    : source === 'location' && location === null
      ? 'pick a location to sell from'
      : source === 'transit' && transit === null
        ? 'pick a transit to sell from'
        : sellPicks.length === 0
          ? bundle
            ? 'fill a quantity on at least one row'
            : `fill quantity + ${perScu ? 'price' : 'total'} on at least one row`
          : bundleBad && bundleTotal.trim() === ''
            ? 'type the bundle total'
            : null;

  // 070: the lines riding in the bundle are exactly N whole copies of
  // one set — the money line will say so
  const { data: stashSets = [] } = useStashSets();
  const soldSet = useMemo(
    () =>
      bundle && !donate && source === 'location'
        ? wholeSetsOf(
            stashSets,
            sellPicks
              .filter((p) => p.priceRaw.trim() === '')
              .map((p) => ({ itemUuid: p.row.itemUuid, quality: p.row.quality, take: p.take })),
          )
        : null,
    [bundle, donate, source, stashSets, sellPicks],
  );
  /** a sale turning into a bundle: line prices go (they were guesses,
   * or the suggestion's amount parked on a line) — and the amount a
   * logbook suggestion brought becomes the bundle total (070) */
  const enterBundle = () => {
    setBundle(true);
    if (fromPlayer && fromPlayer.mode === 'sell') {
      setBundleTotal((cur) => (cur.trim() === '' ? String(Math.round(fromPlayer.total)) : cur));
    }
  };

  const submitSell = async () => {
    setBusy(true);
    setError(null);
    try {
      // an unpriced pick (bundle on, nothing typed) carries null; the
      // bundle total goes along only when something is unpriced (047)
      const unitPriceOf = (p: (typeof sellPicks)[number]): number | null =>
        p.unit ?? (p.total === null ? null : p.total / p.take);
      const bundleMoney = bundleNeeded ? bundleParsed : null;
      // 068: hand to hand, no price on any line
      const gift = donate ? ({ facility: 'direct', donate: true } as const) : { facility };
      if (moneyOnly) {
        await sell.mutateAsync({
          ...gift, peerHandle: peerOut(), recordedBuild, source: 'money',
          bundleTotal: bundleMoney, ...fromLogbook,
        });
      } else if (source === 'location' && location) {
        const picks: PricedHoldingPick[] = sellPicks.map((p) => ({
          holding: holdings.find((h) => h.id === p.row.id)!,
          take: p.take,
          unitPrice: unitPriceOf(p),
          boxes: byBox[p.row.id],
        }));
        if (picks.some((p) => !pickValid(p))) throw new Error('invalid pick');
        await sell.mutateAsync({
          ...gift, peerHandle: peerOut(), recordedBuild, source: 'location',
          locationUuid: location.uuid, picks, bundleTotal: bundleMoney,
          bundleSet: bundleMoney !== null ? soldSet : null, ...fromLogbook,
        });
      } else if (transit) {
        const picks: PricedCargoPick[] = sellPicks.map((p) => ({
          cargo: transit.cargo.find((c: TransitCargoRow) => c.id === p.row.id)!,
          take: p.take,
          unitPrice: unitPriceOf(p),
        }));
        if (picks.some((p) => !cargoPickValid(p))) throw new Error('invalid pick');
        await sell.mutateAsync({
          ...gift, peerHandle: peerOut(), recordedBuild, source: 'transit',
          transit, picks, bundleTotal: bundleMoney, ...fromLogbook,
        });
      }
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  // ---- buy state ----------------------------------------------------
  interface BuyRow {
    id: number;
    query: string;
    material: MaterialRow | null;
    /** xor with material — an item line (033) */
    item: ItemRow | null;
    quality: string;
    qty: string;
    price: string;
  }
  const [nextBuyId, setNextBuyId] = useState(1);
  const blankBuy = (id: number): BuyRow => ({
    id, query: '', material: null, item: null, quality: '', qty: '', price: '',
  });
  const [buyRows, setBuyRows] = useState<BuyRow[]>(() => {
    const rows = Array.from({ length: 3 }, (_, i) => blankBuy(i));
    const bought = fromTerminal?.mode === 'buy' ? (materialsByUuid.get(fromTerminal.materialUuid) ?? null) : null;
    // a purchase from a player: the money is known, the goods are not
    if (fromPlayer?.mode === 'buy') rows[0] = { ...rows[0], price: String(Math.round(fromPlayer.total)) };
    if (fromTerminal && bought) {
      // kiosks sell q0 stock, always; the price field is the line total
      rows[0] = {
        ...rows[0],
        material: bought,
        query: displayMaterialName(bought.name),
        quality: '0',
        qty: formatQty(fromTerminal.scu),
        price: String(Math.round(fromTerminal.total)),
      };
    }
    return rows;
  });
  const [buyLocation, setBuyLocation] = useState<LocationRow | null>(() =>
    prefill?.mode === 'buy' && prefill.locationUuid
      ? (locationsByUuid.get(prefill.locationUuid) ?? null)
      : null,
  );
  // bought goods can land straight on a haul — an existing one, or a
  // NEW one starting at the seller's door (UEX etiquette: buyer
  // travels, then hauls home)
  const [buyDest, setBuyDest] = useState<'location' | 'transit' | 'new'>('location');
  const [buyTransitId, setBuyTransitId] = useState<number | null>(null);
  const buyTransit = activeTransits.find((t) => t.id === buyTransitId) ?? null;
  const [buyMeans, setBuyMeans] = useState<'personal' | 'ship'>('personal');
  const [buyCarrier, setBuyCarrier] = useState('');
  const [buyOrigin, setBuyOrigin] = useState<LocationRow | null>(null);
  const [buyNewDest, setBuyNewDest] = useState<LocationRow | null>(null);

  // quality choices shared with bulk-add (018): gradation ladder via
  // the RAW ore's uuid + special tiers (q0 shop, q500 shop/loot
  // dismantle) where the catalog says the material can have them
  const tiersFor = useMemo(() => {
    const choicesFor = makeQualityChoicesFor(allTiers, materials);
    return (m: MaterialRow): number[] => choicesFor(m.uuid, m.name);
  }, [materials, allTiers]);

  // 033: the pickers' pool follows the kind switch. Shop-refined
  // metals live in both material and commodity pools — dedup keeps
  // the material side (its ladder still offers q0).
  interface BuyHit {
    key: string;
    label: string;
    material: MaterialRow | null;
    item: ItemRow | null;
  }
  const itemPool = useMemo(() => tradableItems([...itemsByUuid.values()]), [itemsByUuid]);
  const buyPool: BuyHit[] = useMemo(() => {
    const out: BuyHit[] = [];
    const seen = new Set<string>();
    const push = (h: BuyHit) => {
      if (!seen.has(h.key)) {
        seen.add(h.key);
        out.push(h);
      }
    };
    if (kind === null || kind === 'material')
      for (const m of resources)
        push({ key: m.uuid, label: displayMaterialName(m.name), material: m, item: null });
    if (kind === null || kind === 'commodity')
      for (const m of commodityMaterials)
        push({ key: m.uuid, label: displayMaterialName(m.name), material: m, item: null });
    if (kind === null || kind === 'stash')
      for (const i of itemPool) push({ key: i.uuid, label: i.name, material: null, item: i });
    return out;
  }, [kind, resources, commodityMaterials, itemPool]);
  // flat goods trade at q0, whatever the facility (023 shop quality)
  const flatCommodity = (m: MaterialRow): boolean =>
    materialKindOf(m, kindCtx.rawFor) === 'commodity';

  const patchBuy = (id: number, part: Partial<BuyRow>) =>
    setBuyRows((rs) => {
      const out = rs.map((r) => (r.id === id ? { ...r, ...part } : r));
      if (out[out.length - 1].material !== null || out[out.length - 1].item !== null) {
        out.push(blankBuy(nextBuyId + 1000));
        setNextBuyId((n) => n + 1);
      }
      return out;
    });

  const buyValidated = useMemo(() => {
    const lines: BuyLine[] = [];
    let incomplete = 0;
    for (const r of buyRows) {
      const touched =
        r.material !== null || r.item !== null || r.query !== '' || r.qty !== '' || r.price !== '';
      if (!touched) continue;
      const qty = Number(r.qty);
      const total = parseAuec(r.price);
      // item lines: fixed q500 (the loot/shop convention — buying
      // crafted at its real quality is parked), priced per piece
      if (r.item !== null) {
        if (!(qty > 0) || total === null) {
          incomplete += 1;
          continue;
        }
        lines.push({
          material_uuid: null,
          item_uuid: r.item.uuid,
          quality: 500,
          quantity: qty,
          unit: 'count',
          unitPrice: total / qty,
        });
        continue;
      }
      const tiers = r.material ? tiersFor(r.material) : [];
      // r.quality '' would coerce to 0 — q0 is legal, empty is not.
      // Materials without synced tier data (orphan harvestables like
      // Sadaryx) take a free 0-1000 value instead — the game has
      // constants for them, our data source doesn't (yet). Blank is
      // never valid: material quality is mandatory (2026-07-22).
      const qualityOk =
        tiers.length === 0
          ? freeQualityValid(r.quality)
          : r.quality !== '' && tiers.includes(Number(r.quality));
      if (r.material === null || !qualityOk || !(qty > 0) || total === null) {
        incomplete += 1;
        continue;
      }
      lines.push({
        material_uuid: r.material.uuid,
        item_uuid: null,
        quality: Number(r.quality),
        quantity: qty,
        unit: 'scu',
        unitPrice: total / qty,
      });
    }
    return { lines, incomplete };
  }, [buyRows, tiersFor]);

  const buyTotal = buyValidated.lines.reduce(
    (acc, l) => acc + Math.round(l.quantity * l.unitPrice),
    0,
  );  // unitPrice is total/qty, so this reconstructs the entered totals
  const buyDestOk =
    buyDest === 'location'
      ? buyLocation !== null
      : buyDest === 'transit'
        ? buyTransit !== null
        : buyOrigin !== null && buyNewDest !== null;
  const canBuy =
    buyDestOk && buyValidated.lines.length > 0 && buyValidated.incomplete === 0 && !busy;
  const buyWhy = busy
    ? null
    : !buyDestOk
      ? buyDest === 'location'
        ? 'pick a destination location'
        : buyDest === 'transit'
          ? 'pick a transit to load into'
          : 'pick origin and destination for the new transit'
      : buyValidated.lines.length === 0
        ? 'add at least one line'
        : null;

  const submitBuy = async () => {
    if (!buyDestOk) return;
    setBusy(true);
    setError(null);
    try {
      await buy.mutateAsync({
        facility,
        peerHandle: peerOut(),
        destination:
          buyDest === 'location'
            ? { kind: 'location', locationUuid: buyLocation!.uuid }
            : buyDest === 'transit'
              ? { kind: 'transit', transitId: buyTransit!.id }
              : {
                  kind: 'newTransit',
                  means: buyMeans,
                  carrier: buyCarrier.trim(),
                  originUuid: buyOrigin!.uuid,
                  destinationUuid: buyNewDest!.uuid,
                },
        recordedBuild,
        lines: buyValidated.lines,
        ...fromLogbook,
      });
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  // ---- shared bits --------------------------------------------------
  const locationPicker = (
    picked: LocationRow | null,
    setPicked: (l: LocationRow | null) => void,
    placeholder: string,
  ) => (
    <LocationPicker
      locations={storageLocations}
      picked={picked}
      onPick={setPicked}
      placeholder={placeholder}
    />
  );

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <header className={styles.head}>
          <h3 className={styles.title}>
            {donate ? 'Donate' : mode === 'sell' ? 'Sell' : mode === 'buy' ? 'Buy' : 'Trade'}
          </h3>
          {mode !== null && !donate && (
          <span className={styles.seg}>
            {(['commodity', 'uex', 'discord'] as const).map((f) => (
              <button
                key={f}
                className={facility === f ? styles.segActive : styles.segBtn}
                onClick={() => {
                  setFacility(f);
                  // sell price semantics flip between per-SCU (kiosk)
                  // and line total — typed values can't be
                  // reinterpreted, so they reset
                  if (mode === 'sell' && (f === 'commodity') !== (facility === 'commodity')) {
                    setTakes((ts) =>
                      Object.fromEntries(
                        Object.entries(ts).map(([id, t]) => [id, { ...t, price: '' }]),
                      ),
                    );
                  }
                  // the kiosk pays per SCU, one commodity at a time — no bundle (047)
                  if (f === 'commodity') setBundle(false);
                  // kiosks sell q0 stock, always — lock picked rows in
                  if (mode === 'buy' && f === 'commodity') {
                    setBuyRows((rs) =>
                      rs.map((r) => (r.material !== null ? { ...r, quality: '0' } : r)),
                    );
                  }
                }}
              >
                {f === 'commodity' ? 'kiosk' : f}
              </button>
            ))}
          </span>
          )}
          <button className={styles.close} title="close" onClick={onClose}>
            ✕
          </button>
        </header>

        {prefill && mode !== null && (
          <div className={styles.fromLog} role="note">
            {fromTerminal && (
              <p>
                <strong>From your logbook</strong> · {prefill.at.slice(0, 10)} {prefill.at.slice(11, 16)} UTC —{' '}
                {prefill.mode === 'sell' ? 'sold' : 'bought'} {formatQty(fromTerminal.scu)} SCU of {prefillName} for{' '}
                {Math.round(prefill.total).toLocaleString('en-US')} aUEC (
                {Math.round(fromTerminal.unitPrice).toLocaleString('en-US')}/SCU) at {prefill.placeLabel}.
              </p>
            )}
            {fromPlayer && (
              <>
                <p>
                  <strong>From your logbook</strong> · {prefill.at.slice(0, 10)} {prefill.at.slice(11, 16)} UTC —{' '}
                  {prefill.mode === 'sell' ? 'received' : 'sent'} {Math.round(prefill.total).toLocaleString('en-US')} aUEC
                  {fromPlayer.counterparty ? ` ${prefill.mode === 'sell' ? 'from' : 'to'} ${fromPlayer.counterparty}` : ''}
                  {(fromPlayer.parts ?? 1) > 1 ? ` in ${fromPlayer.parts} transfers` : ''} at{' '}
                  {prefill.placeLabel}.
                </p>
                <p>
                  {donate
                    ? 'Recorded as a donation: the amount is the money given. Add goods only if you gave some along with it.'
                    : prefill.mode === 'sell'
                      ? 'Pick what you sold: the amount goes on the first line you give a quantity.'
                      : 'Pick what you bought and where it landed: the amount is on the first line.'}
                  {fromPlayer.counterparty
                    ? donate
                      ? ' Their in-game name is kept with it.'
                      : ` Their in-game name is kept with the trade; on UEX an empty handle is saved as it.`
                    : ''}
                </p>
              </>
            )}
            {seed && seed.holdingId !== null && seed.hint.why !== null && (
              <p>
                Quality {seed.hint.quality} is filled in — <em>suggested</em>: {HINT_WORDS[seed.hint.why]}
                {seed.elsewhere && location ? `, recorded at ${location.name}, not at the terminal's place` : ''}.
                Change it if it was another.
              </p>
            )}
            {fromTerminal && seed && seed.holdingId === null && (
              <>
                <p>
                  {seed.hint.candidates.length === 0
                    ? `Materials holds no ${prefillName} here.`
                    : seed.hint.why === 'only'
                      ? `You hold quality ${seed.hint.quality} of it here, but less than was sold.`
                      : `It could be quality ${seed.hint.candidates.join(' or ')} — fill the row you sold.`}{' '}
                  Pick another place it was held at, fix Materials first, or record the trade alone:
                </p>
                <SellOnly
                  prefill={fromTerminal}
                  locationUuid={location?.uuid ?? prefill.locationUuid}
                  recordedBuild={recordedBuild}
                  onDone={onClose}
                />
              </>
            )}
            {fromTerminal?.mode === 'buy' && <p>Kiosk stock is quality 0. Say where it landed.</p>}
          </div>
        )}

        {mode !== null && facility !== 'commodity' && (
          <div className={styles.fieldRow}>
            <span className={styles.label}>Peer</span>
            <input
              className={styles.peerInput}
              placeholder={
                donate
                  ? fromPlayer?.counterparty
                    ? `who it went to (empty = ${fromPlayer.counterparty})`
                    : 'who it went to (optional)'
                  : facility === 'uex' && fromPlayer?.counterparty
                    ? `UEX handle (empty = ${fromPlayer.counterparty})`
                    : `${facility === 'uex' ? 'UEX' : 'Discord'} handle (optional)`
              }
              value={peer}
              onChange={(e) => setPeer(e.target.value)}
            />
          </div>
        )}

        {mode === null ? (
          <div className={styles.choose}>
            <button className={styles.chooseBtn} onClick={() => setMode('buy')}>
              Buy…
              <span className={styles.chooseHint}>
                record a purchase — the goods land in your storage
              </span>
            </button>
            <button className={styles.chooseBtn} onClick={() => setMode('sell')}>
              Sell…
              <span className={styles.chooseHint}>
                sell from stock at a location or a transit
              </span>
            </button>
            <button
              className={styles.chooseBtn}
              onClick={() => {
                setDonate(true);
                setBundle(true);
                setFacility('discord');
                setMode('sell');
              }}
            >
              Donate…
              <span className={styles.chooseHint}>
                give stock or money away — no price, kept out of your trade figures
              </span>
            </button>
          </div>
        ) : mode === 'sell' ? (
          <>
            <div className={styles.fieldRow}>
              <span className={styles.label}>From</span>
              <span className={styles.seg}>
                {(['location', 'transit'] as const).map((s) => (
                  <button
                    key={s}
                    className={source === s ? styles.segActive : styles.segBtn}
                    onClick={() => {
                      setSource(s);
                      setTakes({});
                      setByBox({});
                    }}
                  >
                    {s}
                  </button>
                ))}
              </span>
              <button
                className={styles.segBtn}
                title={
                  bundle
                    ? 'fill every row: full quantity, prices left to the bundle'
                    : 'fill every row: full quantity, market-estimate totals'
                }
                onClick={sellAll}
                disabled={sellRows.length === 0}
              >
                {donate ? 'Give all' : 'Sell all'}
              </button>
              {!perScu && !donate && (
                <button
                  className={bundle ? styles.segActive : styles.segBtn}
                  aria-pressed={bundle}
                  title="one price for the lot: lines you leave unpriced ride in the bundle total — no price is invented for them"
                  onClick={() => {
                    const next = !bundle;
                    if (next) enterBundle();
                    else setBundle(false);
                    // the prefilled estimates are guesses — a bundle keeps
                    // only what you type
                    if (next) {
                      setTakes((ts) =>
                        Object.fromEntries(
                          Object.entries(ts).map(([id, t]) => [id, { ...t, price: '' }]),
                        ),
                      );
                    }
                  }}
                >
                  bundle
                </button>
              )}
              {source === 'location' ? (
                locationPicker(location, setLocation, 'Stock at…')
              ) : (
                <select
                  className={styles.transitSelect}
                  value={transitId ?? ''}
                  onChange={(e) =>
                    setTransitId(e.target.value === '' ? null : Number(e.target.value))
                  }
                >
                  <option value="">pick a transit…</option>
                  {activeTransits.map((t) => (
                    <option key={t.id} value={t.id}>
                      {MEANS_LABEL[t.means]}
                      {t.carrier ? ` "${t.carrier}"` : ''} —{' '}
                      {locationsByUuid.get(t.origin_uuid)?.name ?? '?'} →{' '}
                      {locationsByUuid.get(t.destination_uuid)?.name ?? '?'}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className={styles.filterRow}>
              <Segmented
                options={KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }))}
                value={kind}
                onChange={setKind}
                allowEmpty
                ariaLabel="kind"
              />
              <input
                className={styles.search}
                type="search"
                placeholder="filter by name…"
                aria-label="filter stock by name"
                value={nameQuery}
                onChange={(e) => setNameQuery(e.target.value)}
              />
            </div>
            {/* 051: whole sets sell with one click (as a bundle — one price
                for the suit); a piece sold alone says what it breaks */}
            {source === 'location' && (
              <SetPicks
                rows={sellRows.map((r) => ({
                  id: r.id, itemUuid: r.itemUuid, quality: r.quality, available: r.available,
                  take: Number(takes[r.id]?.take ?? '') || 0,
                }))}
                verb="sell"
                onAdd={(ids) => {
                  const asBundle = !perScu;
                  if (asBundle) enterBundle();
                  setTakes((ts) => {
                    // a bundle keeps only typed prices: switching it on
                    // here drops the estimates, as the bundle button does
                    const next: typeof ts = asBundle && !bundle
                      ? Object.fromEntries(Object.entries(ts).map(([id, t]) => [id, { ...t, price: '' }]))
                      : { ...ts };
                    for (const id of ids) {
                      const cur = next[id] ?? { take: '', price: '' };
                      next[id] = { take: String((Number(cur.take) || 0) + 1), price: asBundle ? '' : cur.price };
                    }
                    return next;
                  });
                }}
              />
            )}
            <div className={styles.stock}>
              {sellRows.length > 0 && sellPinned.length === 0 && sellVisible.length === 0 && (
                <p className={styles.hint}>nothing matches the filter</p>
              )}
              {sellRows.length === 0 && (
                <p className={styles.hint}>
                  {source === 'location'
                    ? location
                      ? `nothing held at ${location.name}`
                      : 'pick a location to list its stock'
                    : transit
                      ? 'this transit carries nothing'
                      : 'pick a transit to list its cargo'}
                </p>
              )}
              {[...sellPinned, ...sellVisible].map((r, i) => {
                const t = takes[r.id] ?? { take: '', price: '' };
                const badTake = t.take !== '' && !(Number(t.take) > 0 && Number(t.take) <= r.available + 0.005);
                // in a bundle an empty price is fine ("in bundle"), a typed one must parse
                const badPrice =
                  t.take !== '' && parseAuec(t.price) === null && (!bundle || t.price.trim() !== '');
                const lastPinned =
                  sellPinned.length > 0 && sellVisible.length > 0 && i === sellPinned.length - 1;
                const specs = pickable(r.id);
                const setTake = (take: string) =>
                  setTakes((ts) => ({
                    ...ts,
                    [r.id]: {
                      take,
                      price:
                        t.price !== '' || take === ''
                          ? t.price
                          : prefillPrice(r.materialUuid, r.itemUuid, r.quality, Number(take)),
                    },
                  }));
                return (
                  <div key={r.id} className={styles.stockRow}>
                    <span className={styles.stockName}>
                      {subjectName(r.materialUuid, r.itemUuid)}
                      {r.quality !== null && <span className={styles.q}>q{r.quality}</span>}
                    </span>
                    <button
                      className={styles.availBtn}
                      title="sell the full amount"
                      onClick={() => fillRow(r)}
                    >
                      {r.unit === 'scu' ? `${formatQty(r.available)} SCU` : `×${formatQty(r.available)}`}
                    </button>
                    {/* 043: the one door — a boxed row hands over whole boxes through the icon;
                        the column is always there so the inputs line up across rows */}
                    {specs ? (
                      <BoxPicker
                        boxes={specs}
                        subject={
                          <>
                            {subjectName(r.materialUuid, r.itemUuid)}
                            {r.quality !== null && ` q${r.quality}`}
                          </>
                        }
                        value={byBox[r.id] ?? []}
                        onChange={(next) => {
                          setByBox((bb) => {
                            const n = { ...bb };
                            if (next.length > 0) n[r.id] = next;
                            else delete n[r.id];
                            return n;
                          });
                          setTake(next.length > 0 ? formatQty(sumBoxes(next)) : '');
                        }}
                      />
                    ) : (
                      <span aria-hidden />
                    )}
                    <input
                      className={badTake ? styles.inputBad : styles.input}
                      placeholder="sell…"
                      inputMode="decimal"
                      value={t.take}
                      onChange={(e) => {
                        setTake(e.target.value);
                        adoptBoxes(r.id, e.target.value);
                      }}
                    />
                    <input
                      className={badPrice ? styles.inputBad : styles.input}
                      disabled={donate}
                      placeholder={
                        donate
                          ? 'gift'
                          : perScu
                          ? r.unit === 'scu'
                            ? 'aUEC/SCU'
                            : 'aUEC each'
                          : bundle
                            ? 'in bundle'
                            : 'total aUEC'
                      }
                      inputMode="numeric"
                      title={
                        perScu
                          ? "the kiosk's per-SCU price — its on-screen total can lie (it sums only one box stack)"
                          : bundle
                            ? 'leave empty to let this line ride in the bundle; type a figure only when this line settled on its own'
                            : 'what the deal settled at, for this line'
                      }
                      value={t.price}
                      onChange={(e) =>
                        setTakes((ts) => ({ ...ts, [r.id]: { ...t, price: e.target.value } }))
                      }
                    />
                    {lastPinned && <div className={styles.pinnedSep} aria-hidden />}
                  </div>
                );
              })}
            </div>

            <footer className={styles.foot}>
              <span className={styles.footLeft}>
                <span className={styles.tip}>
                  tip: click a stock number to {donate ? 'give' : 'sell'} all of it
                </span>
                {perScu && (
                  <span className={styles.tip}>
                    kiosk screens can total only one box stack — enter ¤/SCU, the total computes
                  </span>
                )}
                {sellWhy && <span className={styles.why}>{sellWhy}</span>}
              </span>
              {error && <span className={styles.error}>{error}</span>}
              {sellInvalid > 0 && (
                <span className={styles.warn}>
                  {sellInvalid} row{sellInvalid > 1 ? 's' : ''} invalid
                </span>
              )}
              {soldSet && bundleNeeded && (
                <span className={styles.tip} title="the money line in your trade log will carry the set's name, and Top earners counts it under that name">
                  recorded as {soldSet.count > 1 ? `${soldSet.count} × ` : ''}“{soldSet.name}”
                </span>
              )}
              {bundle && (
                <input
                  className={bundleBad && bundleTotal.trim() !== '' ? styles.inputBad : styles.input}
                  placeholder={donate ? 'money given, aUEC (optional)' : soldSet ? 'set price aUEC' : 'bundle total aUEC'}
                  aria-label={donate ? 'money given' : 'bundle total'}
                  inputMode="numeric"
                  title={
                    donate
                      ? 'aUEC you gave along — leave empty when you gave goods only'
                      : 'what the lot settled at — covers every line left unpriced (0 when the rest was thrown in)'
                  }
                  value={bundleTotal}
                  onChange={(e) => setBundleTotal(e.target.value)}
                />
              )}
              <span className={styles.dealTotal}>
                {sellTotal > 0 ? `${formatAuec(sellTotal)} aUEC` : ''}
              </span>
              <button className={styles.submit} disabled={!canSell} onClick={() => void submitSell()}>
                {busy
                  ? 'Recording…'
                  : donate
                    ? moneyOnly
                      ? 'Record the donation'
                      : `Donate ${sellPicks.length} line${sellPicks.length === 1 ? '' : 's'}`
                    : `Sell ${sellPicks.length} line${sellPicks.length === 1 ? '' : 's'}${bundleNeeded ? ' · bundle' : ''}`}
              </button>
            </footer>
          </>
        ) : (
          <>
            <div className={styles.fieldRow}>
              <span className={styles.label}>Into</span>
              <span className={styles.seg}>
                {(
                  [
                    ['location', 'location'],
                    ['transit', 'transit'],
                    ['new', 'new transit'],
                  ] as const
                ).map(([d, label]) => (
                  <button
                    key={d}
                    className={buyDest === d ? styles.segActive : styles.segBtn}
                    onClick={() => setBuyDest(d)}
                  >
                    {label}
                  </button>
                ))}
              </span>
              {buyDest === 'location' &&
                locationPicker(buyLocation, setBuyLocation, 'Deliver to…')}
              {buyDest === 'transit' && (
                <select
                  className={styles.transitSelect}
                  value={buyTransitId ?? ''}
                  onChange={(e) =>
                    setBuyTransitId(e.target.value === '' ? null : Number(e.target.value))
                  }
                >
                  <option value="">pick a transit…</option>
                  {activeTransits.map((t) => (
                    <option key={t.id} value={t.id}>
                      {MEANS_LABEL[t.means]}
                      {t.carrier ? ` "${t.carrier}"` : ''} —{' '}
                      {locationsByUuid.get(t.origin_uuid)?.name ?? '?'} →{' '}
                      {locationsByUuid.get(t.destination_uuid)?.name ?? '?'}
                    </option>
                  ))}
                </select>
              )}
              {buyDest === 'new' && (
                <span className={styles.seg}>
                  {(['personal', 'ship'] as const).map((m) => (
                    <button
                      key={m}
                      className={buyMeans === m ? styles.segActive : styles.segBtn}
                      onClick={() => setBuyMeans(m)}
                    >
                      {m}
                    </button>
                  ))}
                </span>
              )}
              {buyDest === 'new' && (
                <input
                  className={styles.peerInput}
                  placeholder={buyMeans === 'ship' ? 'which ship? (free text)' : 'carrier… (free text)'}
                  value={buyCarrier}
                  onChange={(e) => setBuyCarrier(e.target.value)}
                />
              )}
            </div>
            {buyDest === 'new' && (
              <>
                <div className={styles.fieldRow}>
                  <span className={styles.label}>From</span>
                  {locationPicker(buyOrigin, setBuyOrigin, 'Bought at… (the seller’s door)')}
                </div>
                <div className={styles.fieldRow}>
                  <span className={styles.label}>To</span>
                  {locationPicker(buyNewDest, setBuyNewDest, 'Hauling to…')}
                </div>
              </>
            )}

            <div className={styles.filterRow}>
              <Segmented
                options={KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }))}
                value={kind}
                onChange={setKind}
                allowEmpty
                ariaLabel="kind"
              />
              <span className={styles.tip}>the pickers below offer this shelf</span>
            </div>
            <div className={styles.stock}>
              {buyRows.map((r) => {
                const tiers = r.material ? tiersFor(r.material) : [];
                return (
                  <div key={r.id} className={styles.buyRow}>
                    {r.material || r.item ? (
                      <button
                        className={styles.picked}
                        onClick={() =>
                          patchBuy(r.id, { material: null, item: null, query: '', quality: '' })
                        }
                      >
                        {r.item ? r.item.name : displayMaterialName(r.material!.name)} ✕
                      </button>
                    ) : (
                      <Autocomplete
                        placeholder={
                          kind === 'stash'
                            ? 'Item…'
                            : kind !== null
                              ? 'Material…'
                              : 'Material or item…'
                        }
                        query={r.query}
                        onQuery={(q) => patchBuy(r.id, { query: q })}
                        hits={r.query ? fuzzyFilter(r.query, buyPool, (h) => h.label, 6) : []}
                        keyOf={(h) => h.key}
                        onPick={(h) =>
                          patchBuy(
                            r.id,
                            h.item !== null
                              ? { item: h.item, material: null, query: '' }
                              : {
                                  material: h.material,
                                  item: null,
                                  query: '',
                                  // kiosk stock and flat commodities are always q0
                                  quality:
                                    facility === 'commodity' || flatCommodity(h.material!)
                                      ? '0'
                                      : '',
                                },
                          )
                        }
                        renderHit={(h) => h.label}
                      />
                    )}
                    {r.item !== null ? (
                      <span
                        className={styles.qFixed}
                        title="the loot/shop convention — buying crafted at its real quality is a future step"
                      >
                        q500
                      </span>
                    ) : r.material !== null && tiers.length === 0 ? (
                      // no synced tier constants (orphan harvestables:
                      // Sadaryx q797 exists in game) — free 0-1000
                      // entry, blank = quality-less
                      <input
                        className={
                          r.quality !== '' && !freeQualityValid(r.quality)
                            ? styles.inputBad
                            : styles.quality
                        }
                        placeholder="q 0-1000"
                        inputMode="numeric"
                        disabled={
                          facility === 'commodity' ||
                          (r.material !== null && flatCommodity(r.material))
                        }
                        title={
                          facility === 'commodity'
                            ? 'kiosk stock is always q0'
                            : r.material !== null && flatCommodity(r.material)
                              ? 'commodities trade flat at q0'
                              : 'tier constants for this material are not synced — enter the observed quality'
                        }
                        value={r.quality}
                        onChange={(e) => patchBuy(r.id, { quality: e.target.value })}
                      />
                    ) : (
                      <select
                        className={styles.quality}
                        disabled={
                          r.material === null ||
                          facility === 'commodity' ||
                          flatCommodity(r.material)
                        }
                        title={
                          facility === 'commodity'
                            ? 'kiosk stock is always q0'
                            : r.material !== null && flatCommodity(r.material)
                              ? 'commodities trade flat at q0'
                              : undefined
                        }
                        value={r.quality}
                        onChange={(e) => patchBuy(r.id, { quality: e.target.value })}
                      >
                        <option value="">q…</option>
                        {tiers.map((t) => (
                          <option key={t} value={t}>
                            {t === 0 ? 'q0 (shop)' : `q${t}`}
                          </option>
                        ))}
                      </select>
                    )}
                    <input
                      className={styles.input}
                      placeholder={
                        r.item !== null ||
                        (r.material !== null && pieceUuids.has(r.material.uuid))
                          ? 'pcs'
                          : 'SCU'
                      }
                      inputMode="decimal"
                      value={r.qty}
                      onChange={(e) => patchBuy(r.id, { qty: e.target.value })}
                    />
                    <input
                      className={styles.input}
                      placeholder="total aUEC"
                      inputMode="numeric"
                      title="what the deal settled at, for this line"
                      value={r.price}
                      onChange={(e) => patchBuy(r.id, { price: e.target.value })}
                    />
                  </div>
                );
              })}
            </div>

            <footer className={styles.foot}>
              <span className={styles.footLeft}>
                {buyWhy && <span className={styles.why}>{buyWhy}</span>}
              </span>
              {error && <span className={styles.error}>{error}</span>}
              {buyValidated.incomplete > 0 && (
                <span className={styles.warn}>
                  {buyValidated.incomplete} row{buyValidated.incomplete > 1 ? 's' : ''} incomplete
                </span>
              )}
              <span className={styles.dealTotal}>
                {buyTotal > 0 ? `${formatAuec(buyTotal)} aUEC` : ''}
              </span>
              <button className={styles.submit} disabled={!canBuy} onClick={() => void submitBuy()}>
                {busy ? 'Recording…' : `Buy ${buyValidated.lines.length} line${buyValidated.lines.length === 1 ? '' : 's'}`}
              </button>
            </footer>
          </>
        )}
      </div>
    </div>
  );
}
