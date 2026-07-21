/**
 * Sell/Buy dialog (feature 008). Sell draws from a validated stock
 * source — holdings at a location or an active transit's cargo — with
 * partial takes; unit prices prefill from the synced market data. Buy
 * is add-holding (strictly validated subject/quality) plus the trade
 * extras. Everything lands in the trade log.
 */
import { Fragment, useEffect, useMemo, useState } from 'react';
import { Autocomplete } from '@/components/Autocomplete/Autocomplete';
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
import { fuzzyFilter, WORD_START_SCORE } from '@/lib/fuzzy';
import { pickValid } from '@/lib/logistics';
import { formatQty } from '@/lib/quantity';
import { freeQualityValid } from '@/lib/quality';
import { curatedQualityTiers } from '@/lib/qualityTiersVocab';
import { cargoPickValid, resolveSellPrice, type PriceBook } from '@/lib/trade';
import type { HoldingRow, QualityTierRow, TransitCargoRow } from '@/types/materials';
import type { ItemRow, LocationRow, MaterialRow } from '@/types/crafting';
import styles from './TradeDialog.module.scss';

type Facility = 'commodity' | 'uex' | 'discord';

const MEANS_LABEL = { personal: 'personal', ship: 'ship' } as const;

export function TradeDialog({
  mode,
  holdings,
  transits,
  storageLocations,
  locationsByUuid,
  materials,
  resources,
  materialsByUuid,
  itemsByUuid,
  commodityByItem,
  allTiers,
  book,
  recordedBuild,
  onClose,
}: {
  mode: 'sell' | 'buy';
  holdings: HoldingRow[];
  transits: Transit[];
  storageLocations: LocationRow[];
  locationsByUuid: Map<string, LocationRow>;
  /** full catalog — feeds the raw→refined tier links */
  materials: MaterialRow[];
  /** the curated buy universe (one row per manageable form) */
  resources: MaterialRow[];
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
  const [facility, setFacility] = useState<Facility>('commodity');
  const [peer, setPeer] = useState('');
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
  const [locQuery, setLocQuery] = useState('');
  const [location, setLocation] = useState<LocationRow | null>(null);
  const [transitId, setTransitId] = useState<number | null>(null);
  /** per source-row id: { take, price } as typed */
  const [takes, setTakes] = useState<Record<number, { take: string; price: string }>>({});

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

  // Items-context rows (012): item stock that is NOT a commodity in
  // disguise — gems keep sitting with the materials
  const inItemsSection = (itemUuid: string | null): boolean =>
    itemUuid !== null && !commodityByItem.has(itemUuid);

  const sellRows: Array<{
    id: number;
    materialUuid: string | null;
    itemUuid: string | null;
    quality: number | null;
    available: number;
    unit: 'scu' | 'count';
  }> = useMemo(() => {
    const raw =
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
    // materials section first, items after (visual sectioning, one deal
    // can still mix both); within each group: name A→Z, then quality
    // ascending (unspecified first)
    const bySubject = (a: (typeof raw)[number], b: (typeof raw)[number]) =>
      subjectName(a.materialUuid, a.itemUuid).localeCompare(
        subjectName(b.materialUuid, b.itemUuid),
      ) || (a.quality ?? -1) - (b.quality ?? -1);
    return [
      ...raw.filter((r) => !inItemsSection(r.itemUuid)).sort(bySubject),
      ...raw.filter((r) => inItemsSection(r.itemUuid)).sort(bySubject),
    ];
  }, [source, location, transit, holdings, commodityByItem]); // eslint-disable-line react-hooks/exhaustive-deps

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
  const sellInvalid = sellPicks.filter(
    (p) => !(p.take > 0 && p.take <= p.row.available + 0.005) || p.total === null,
  ).length;
  const sellTotal = sellPicks.reduce((acc, p) => acc + (p.total ?? 0), 0);

  // fill one row with its FULL (display-rounded — no 3.639999) amount;
  // typed prices survive, empty ones get the market estimate
  const fillRow = (r: (typeof sellRows)[number]) =>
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

  // the kiosk dump-everything move
  const sellAll = () => sellRows.forEach(fillRow);

  const canSell =
    sellPicks.length > 0 &&
    sellInvalid === 0 &&
    (source === 'location' ? location !== null : transit !== null) &&
    !busy;
  // why the button is disabled — the form has no mandatory-field marks
  const sellWhy = busy
    ? null
    : source === 'location' && location === null
      ? 'pick a location to sell from'
      : source === 'transit' && transit === null
        ? 'pick a transit to sell from'
        : sellPicks.length === 0
          ? `fill quantity + ${perScu ? 'price' : 'total'} on at least one row`
          : null;

  const submitSell = async () => {
    setBusy(true);
    setError(null);
    try {
      if (source === 'location' && location) {
        const picks: PricedHoldingPick[] = sellPicks.map((p) => ({
          holding: holdings.find((h) => h.id === p.row.id)!,
          take: p.take,
          unitPrice: p.unit ?? p.total! / p.take,
        }));
        if (picks.some((p) => !pickValid(p))) throw new Error('invalid pick');
        await sell.mutateAsync({
          facility, peerHandle: peer.trim(), recordedBuild, source: 'location',
          locationUuid: location.uuid, picks,
        });
      } else if (transit) {
        const picks: PricedCargoPick[] = sellPicks.map((p) => ({
          cargo: transit.cargo.find((c: TransitCargoRow) => c.id === p.row.id)!,
          take: p.take,
          unitPrice: p.unit ?? p.total! / p.take,
        }));
        if (picks.some((p) => !cargoPickValid(p))) throw new Error('invalid pick');
        await sell.mutateAsync({
          facility, peerHandle: peer.trim(), recordedBuild, source: 'transit',
          transit, picks,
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
    quality: string;
    qty: string;
    price: string;
  }
  const [nextBuyId, setNextBuyId] = useState(1);
  const blankBuy = (id: number): BuyRow => ({
    id, query: '', material: null, quality: '', qty: '', price: '',
  });
  const [buyRows, setBuyRows] = useState<BuyRow[]>(() =>
    Array.from({ length: 3 }, (_, i) => blankBuy(i)),
  );
  const [buyLocQuery, setBuyLocQuery] = useState('');
  const [buyLocation, setBuyLocation] = useState<LocationRow | null>(null);
  // bought goods can land straight on a haul — an existing one, or a
  // NEW one starting at the seller's door (UEX etiquette: buyer
  // travels, then hauls home)
  const [buyDest, setBuyDest] = useState<'location' | 'transit' | 'new'>('location');
  const [buyTransitId, setBuyTransitId] = useState<number | null>(null);
  const buyTransit = activeTransits.find((t) => t.id === buyTransitId) ?? null;
  const [buyMeans, setBuyMeans] = useState<'personal' | 'ship'>('personal');
  const [buyCarrier, setBuyCarrier] = useState('');
  const [buyOriginQuery, setBuyOriginQuery] = useState('');
  const [buyOrigin, setBuyOrigin] = useState<LocationRow | null>(null);
  const [buyNewDestQuery, setBuyNewDestQuery] = useState('');
  const [buyNewDest, setBuyNewDest] = useState<LocationRow | null>(null);

  // tiers are recorded under the RAW ore's uuid (same as bulk-add);
  // q0 is always legal for tiered materials — shop/mission stock
  const tiersFor = useMemo(() => {
    const rawByRefined = new Map(
      materials
        .filter((m) => m.refines_to_uuid !== null)
        .map((m) => [m.refines_to_uuid!, m.uuid]),
    );
    return (m: MaterialRow): number[] => {
      const uuids = new Set([m.uuid, rawByRefined.get(m.uuid)].filter(Boolean));
      let tiers = allTiers
        .filter((t) => uuids.has(t.material_uuid))
        .map((t) => t.quality_value)
        .sort((a, b) => b - a);
      // polyfill: curated constants IFF the sync carries nothing
      if (tiers.length === 0) {
        const curated = curatedQualityTiers(m.name);
        if (curated) tiers = [...curated].sort((a, b) => b - a);
      }
      return tiers.length > 0 ? [...tiers, 0] : tiers;
    };
  }, [materials, allTiers]);

  const patchBuy = (id: number, part: Partial<BuyRow>) =>
    setBuyRows((rs) => {
      const out = rs.map((r) => (r.id === id ? { ...r, ...part } : r));
      if (out[out.length - 1].material !== null) {
        out.push(blankBuy(nextBuyId + 1000));
        setNextBuyId((n) => n + 1);
      }
      return out;
    });

  // ---- items buy lane (012): its own editor so the strictly
  // validated materials inputs stay clean; both lanes submit together
  interface ItemBuyRow {
    id: number;
    query: string;
    item: ItemRow | null;
    quality: string;
    qty: string;
    price: string;
  }
  const [buyGoods, setBuyGoods] = useState<'materials' | 'items'>('materials');
  const [nextItemBuyId, setNextItemBuyId] = useState(1);
  const blankItemBuy = (id: number): ItemBuyRow => ({
    id, query: '', item: null, quality: '', qty: '', price: '',
  });
  const [itemBuyRows, setItemBuyRows] = useState<ItemBuyRow[]>(() =>
    Array.from({ length: 3 }, (_, i) => blankItemBuy(i)),
  );
  const patchItemBuy = (id: number, part: Partial<ItemBuyRow>) =>
    setItemBuyRows((rs) => {
      const out = rs.map((r) => (r.id === id ? { ...r, ...part } : r));
      if (out[out.length - 1].item !== null) {
        out.push(blankItemBuy(nextItemBuyId + 1000));
        setNextItemBuyId((n) => n + 1);
      }
      return out;
    });
  // the Items context: non-commodity catalog items (gems buy as materials)
  const pickableItems = useMemo(
    () =>
      [...itemsByUuid.values()]
        .filter(
          (i) =>
            i.commodity_uuid === null &&
            i.name !== '(unnamed)' &&
            !i.name.includes('PLACEHOLDER'),
        )
        .sort((a, b) => a.name.localeCompare(b.name)),
    [itemsByUuid],
  );

  const buyValidated = useMemo(() => {
    const lines: BuyLine[] = [];
    let incomplete = 0;
    for (const r of buyRows) {
      const touched = r.material !== null || r.query !== '' || r.qty !== '' || r.price !== '';
      if (!touched) continue;
      const qty = Number(r.qty);
      const total = parseAuec(r.price);
      const tiers = r.material ? tiersFor(r.material) : [];
      // r.quality '' would coerce to 0 — q0 is legal, empty is not.
      // Materials without synced tier data (orphan harvestables like
      // Sadaryx) take a free 0-1000 value instead — the game has
      // constants for them, our data source doesn't (yet).
      const qualityOk =
        tiers.length === 0
          ? r.quality === '' || freeQualityValid(r.quality)
          : r.quality !== '' && tiers.includes(Number(r.quality));
      if (r.material === null || !qualityOk || !(qty > 0) || total === null) {
        incomplete += 1;
        continue;
      }
      lines.push({
        material_uuid: r.material.uuid,
        item_uuid: null,
        quality: r.quality === '' ? null : Number(r.quality),
        quantity: qty,
        unit: 'scu',
        unitPrice: total / qty,
      });
    }
    for (const r of itemBuyRows) {
      const touched = r.item !== null || r.query !== '' || r.qty !== '' || r.price !== '';
      if (!touched) continue;
      const qty = Number(r.qty);
      const total = parseAuec(r.price);
      // blank quality = unspecified (counts as the q500 loot default)
      const qualityOk = r.quality === '' || freeQualityValid(r.quality);
      if (r.item === null || !qualityOk || !Number.isInteger(qty) || qty < 1 || total === null) {
        incomplete += 1;
        continue;
      }
      lines.push({
        material_uuid: null,
        item_uuid: r.item.uuid,
        quality: r.quality === '' ? null : Number(r.quality),
        quantity: qty,
        unit: 'count',
        unitPrice: total / qty,
      });
    }
    return { lines, incomplete };
  }, [buyRows, itemBuyRows, tiersFor]);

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
        peerHandle: peer.trim(),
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
    query: string,
    setQuery: (q: string) => void,
    placeholder: string,
  ) =>
    picked ? (
      <button
        className={styles.picked}
        onClick={() => {
          setPicked(null);
          setQuery('');
        }}
      >
        {picked.name} ✕
      </button>
    ) : (
      <Autocomplete
        placeholder={placeholder}
        query={query}
        onQuery={setQuery}
        hits={fuzzyFilter(query, storageLocations, (l) => l.name, 8, WORD_START_SCORE)}
        keyOf={(l) => l.uuid}
        onPick={setPicked}
        renderHit={(l) => l.name}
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
          <h3 className={styles.title}>{mode === 'sell' ? 'Sell' : 'Buy'}</h3>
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
                  // kiosks/shops sell q0 stock, always — lock picked rows in
                  if (mode === 'buy' && f === 'commodity') {
                    setBuyRows((rs) =>
                      rs.map((r) => (r.material !== null ? { ...r, quality: '0' } : r)),
                    );
                    setItemBuyRows((rs) =>
                      rs.map((r) => (r.item !== null ? { ...r, quality: '0' } : r)),
                    );
                  }
                }}
              >
                {f === 'commodity' ? 'kiosk' : f}
              </button>
            ))}
          </span>
          <button className={styles.close} title="close" onClick={onClose}>
            ✕
          </button>
        </header>

        {facility !== 'commodity' && (
          <div className={styles.fieldRow}>
            <span className={styles.label}>Peer</span>
            <input
              className={styles.peerInput}
              placeholder={`${facility === 'uex' ? 'UEX' : 'Discord'} handle (optional)`}
              value={peer}
              onChange={(e) => setPeer(e.target.value)}
            />
          </div>
        )}

        {mode === 'sell' ? (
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
                    }}
                  >
                    {s}
                  </button>
                ))}
              </span>
              <button
                className={styles.segBtn}
                title="fill every row: full quantity, market-estimate totals"
                onClick={sellAll}
                disabled={sellRows.length === 0}
              >
                Sell all
              </button>
              {source === 'location' ? (
                locationPicker(location, setLocation, locQuery, setLocQuery, 'Stock at…')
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

            <div className={styles.stock}>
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
              {sellRows.map((r, i) => {
                const t = takes[r.id] ?? { take: '', price: '' };
                const badTake = t.take !== '' && !(Number(t.take) > 0 && Number(t.take) <= r.available + 0.005);
                const badPrice = t.take !== '' && parseAuec(t.price) === null;
                // section break where materials end and items begin —
                // only when the list actually holds both
                const header =
                  inItemsSection(r.itemUuid) &&
                  (i === 0 || !inItemsSection(sellRows[i - 1].itemUuid)) &&
                  i > 0 ? (
                    <div className={styles.stockSection}>items</div>
                  ) : null;
                return (
                  <Fragment key={r.id}>
                  {header}
                  <div className={styles.stockRow}>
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
                    <input
                      className={badTake ? styles.inputBad : styles.input}
                      placeholder="sell…"
                      inputMode="decimal"
                      value={t.take}
                      onChange={(e) =>
                        setTakes((ts) => ({
                          ...ts,
                          [r.id]: {
                            take: e.target.value,
                            price:
                              t.price !== '' || e.target.value === ''
                                ? t.price
                                : prefillPrice(
                                    r.materialUuid, r.itemUuid, r.quality,
                                    Number(e.target.value),
                                  ),
                          },
                        }))
                      }
                    />
                    <input
                      className={badPrice ? styles.inputBad : styles.input}
                      placeholder={
                        perScu ? (r.unit === 'scu' ? 'aUEC/SCU' : 'aUEC each') : 'total aUEC'
                      }
                      inputMode="numeric"
                      title={
                        perScu
                          ? "the kiosk's per-SCU price — its on-screen total can lie (it sums only one box stack)"
                          : 'what the deal settled at, for this line'
                      }
                      value={t.price}
                      onChange={(e) =>
                        setTakes((ts) => ({ ...ts, [r.id]: { ...t, price: e.target.value } }))
                      }
                    />
                  </div>
                  </Fragment>
                );
              })}
            </div>

            <footer className={styles.foot}>
              <span className={styles.footLeft}>
                <span className={styles.tip}>tip: click a stock number to sell all of it</span>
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
              <span className={styles.dealTotal}>
                {sellTotal > 0 ? `${formatAuec(sellTotal)} aUEC` : ''}
              </span>
              <button className={styles.submit} disabled={!canSell} onClick={() => void submitSell()}>
                {busy ? 'Recording…' : `Sell ${sellPicks.length} line${sellPicks.length === 1 ? '' : 's'}`}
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
                locationPicker(buyLocation, setBuyLocation, buyLocQuery, setBuyLocQuery, 'Deliver to…')}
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
                  {locationPicker(
                    buyOrigin, setBuyOrigin, buyOriginQuery, setBuyOriginQuery,
                    'Bought at… (the seller’s door)',
                  )}
                </div>
                <div className={styles.fieldRow}>
                  <span className={styles.label}>To</span>
                  {locationPicker(
                    buyNewDest, setBuyNewDest, buyNewDestQuery, setBuyNewDestQuery,
                    'Hauling to…',
                  )}
                </div>
              </>
            )}

            <div className={styles.fieldRow}>
              <span className={styles.label}>Goods</span>
              <span className={styles.seg}>
                {(['materials', 'items'] as const).map((g) => (
                  <button
                    key={g}
                    className={buyGoods === g ? styles.segActive : styles.segBtn}
                    onClick={() => setBuyGoods(g)}
                  >
                    {g}
                  </button>
                ))}
              </span>
              <span className={styles.goodsHint}>
                {buyGoods === 'items'
                  ? 'owned items land in Items, counted per piece'
                  : ''}
              </span>
            </div>

            {buyGoods === 'items' ? (
              <div className={styles.stock}>
                {itemBuyRows.map((r) => (
                  <div key={r.id} className={styles.buyRow}>
                    {r.item ? (
                      <button
                        className={styles.picked}
                        onClick={() => patchItemBuy(r.id, { item: null, query: '', quality: '' })}
                      >
                        {r.item.name} ✕
                      </button>
                    ) : (
                      <Autocomplete
                        placeholder="Item…"
                        query={r.query}
                        onQuery={(q) => patchItemBuy(r.id, { query: q })}
                        hits={r.query ? fuzzyFilter(r.query, pickableItems, (i) => i.name, 6) : []}
                        keyOf={(i) => i.uuid}
                        onPick={(i) =>
                          patchItemBuy(r.id, {
                            item: i,
                            query: '',
                            // shop stock is q0; player deals default to
                            // the unknown-provenance 500
                            quality: facility === 'commodity' ? '0' : '500',
                          })
                        }
                        renderHit={(i) => (
                          <>
                            {i.name}
                            <span className={styles.hitMeta}>
                              {[i.type_label, i.sub_type_label].filter(Boolean).join(' · ')}
                            </span>
                          </>
                        )}
                      />
                    )}
                    <input
                      className={
                        r.quality !== '' && !freeQualityValid(r.quality)
                          ? styles.inputBad
                          : styles.quality
                      }
                      placeholder="q 0-1000"
                      inputMode="numeric"
                      disabled={facility === 'commodity'}
                      title={
                        facility === 'commodity'
                          ? 'shop stock is always q0'
                          : 'blank = unspecified (counts as q500)'
                      }
                      value={r.quality}
                      onChange={(e) => patchItemBuy(r.id, { quality: e.target.value })}
                    />
                    <input
                      className={styles.input}
                      placeholder="count"
                      inputMode="numeric"
                      value={r.qty}
                      onChange={(e) =>
                        patchItemBuy(r.id, { qty: e.target.value.replace(/\D/g, '') })
                      }
                    />
                    <input
                      className={styles.input}
                      placeholder="total aUEC"
                      inputMode="numeric"
                      title="what the deal settled at, for this line"
                      value={r.price}
                      onChange={(e) => patchItemBuy(r.id, { price: e.target.value })}
                    />
                  </div>
                ))}
              </div>
            ) : (
            <div className={styles.stock}>
              {buyRows.map((r) => {
                const tiers = r.material ? tiersFor(r.material) : [];
                return (
                  <div key={r.id} className={styles.buyRow}>
                    {r.material ? (
                      <button
                        className={styles.picked}
                        onClick={() => patchBuy(r.id, { material: null, query: '', quality: '' })}
                      >
                        {displayMaterialName(r.material.name)} ✕
                      </button>
                    ) : (
                      <Autocomplete
                        placeholder="Material…"
                        query={r.query}
                        onQuery={(q) => patchBuy(r.id, { query: q })}
                        hits={
                          r.query
                            ? fuzzyFilter(
                                r.query,
                                resources,
                                (m) => displayMaterialName(m.name),
                                6,
                              )
                            : []
                        }
                        keyOf={(m) => m.uuid}
                        onPick={(m) =>
                          patchBuy(r.id, {
                            material: m,
                            query: '',
                            // kiosk stock is always q0
                            quality: facility === 'commodity' ? '0' : '',
                          })
                        }
                        renderHit={(m) => displayMaterialName(m.name)}
                      />
                    )}
                    {r.material !== null && tiers.length === 0 ? (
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
                        disabled={facility === 'commodity'}
                        title={
                          facility === 'commodity'
                            ? 'kiosk stock is always q0'
                            : 'tier constants for this material are not synced — enter the observed quality'
                        }
                        value={r.quality}
                        onChange={(e) => patchBuy(r.id, { quality: e.target.value })}
                      />
                    ) : (
                      <select
                        className={styles.quality}
                        disabled={r.material === null || facility === 'commodity'}
                        title={facility === 'commodity' ? 'kiosk stock is always q0' : undefined}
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
                      placeholder="SCU"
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
            )}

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
