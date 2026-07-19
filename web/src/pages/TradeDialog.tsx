/**
 * Sell/Buy dialog (feature 008). Sell draws from a validated stock
 * source — holdings at a location or an active transit's cargo — with
 * partial takes; unit prices prefill from the synced market data. Buy
 * is add-holding (strictly validated subject/quality) plus the trade
 * extras. Everything lands in the trade log.
 */
import { useEffect, useMemo, useState } from 'react';
import { Autocomplete } from '@/components/Autocomplete/Autocomplete';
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
  materials: MaterialRow[];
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

  const prefillPrice = (
    materialUuid: string | null,
    itemUuid: string | null,
    quality: number | null,
  ): string => {
    const p = resolveSellPrice(book, priceUuids(materialUuid, itemUuid), quality);
    return p.unitPrice !== null ? String(p.unitPrice) : '';
  };

  const sellRows: Array<{
    id: number;
    materialUuid: string | null;
    itemUuid: string | null;
    quality: number | null;
    available: number;
    unit: 'scu' | 'count';
  }> = useMemo(() => {
    if (source === 'location') {
      if (!location) return [];
      return holdings
        .filter((h) => h.location_uuid === location.uuid)
        .map((h) => ({
          id: h.id,
          materialUuid: h.material_uuid,
          itemUuid: h.item_uuid,
          quality: h.quality,
          available: Number(h.quantity),
          unit: h.unit,
        }));
    }
    if (!transit) return [];
    return transit.cargo.map((c) => ({
      id: c.id,
      materialUuid: c.material_uuid,
      itemUuid: c.item_uuid,
      quality: c.quality,
      available: Number(c.quantity),
      unit: c.unit,
    }));
  }, [source, location, transit, holdings]);

  const sellPicks = useMemo(
    () =>
      sellRows
        .filter((r) => (takes[r.id]?.take ?? '') !== '')
        .map((r) => ({
          row: r,
          take: Number(takes[r.id].take),
          price: Number(takes[r.id].price),
          priceRaw: takes[r.id].price,
        })),
    [sellRows, takes],
  );
  const sellInvalid = sellPicks.filter(
    (p) =>
      !(p.take > 0 && p.take <= p.row.available) ||
      p.priceRaw === '' ||
      !(p.price >= 0),
  ).length;
  const sellTotal = sellPicks.reduce(
    (acc, p) => acc + (p.take > 0 && p.price >= 0 ? Math.round(p.take * p.price) : 0),
    0,
  );

  const canSell =
    sellPicks.length > 0 &&
    sellInvalid === 0 &&
    (source === 'location' ? location !== null : transit !== null) &&
    !busy;

  const submitSell = async () => {
    setBusy(true);
    setError(null);
    try {
      if (source === 'location' && location) {
        const picks: PricedHoldingPick[] = sellPicks.map((p) => ({
          holding: holdings.find((h) => h.id === p.row.id)!,
          take: p.take,
          unitPrice: p.price,
        }));
        if (picks.some((p) => !pickValid(p))) throw new Error('invalid pick');
        await sell.mutateAsync({
          facility, peerHandle: peer.trim(), source: 'location',
          locationUuid: location.uuid, picks,
        });
      } else if (transit) {
        const picks: PricedCargoPick[] = sellPicks.map((p) => ({
          cargo: transit.cargo.find((c: TransitCargoRow) => c.id === p.row.id)!,
          take: p.take,
          unitPrice: p.price,
        }));
        if (picks.some((p) => !cargoPickValid(p))) throw new Error('invalid pick');
        await sell.mutateAsync({
          facility, peerHandle: peer.trim(), source: 'transit', transit, picks,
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

  // tiers are recorded under the RAW ore's uuid (same as bulk-add)
  const tiersFor = useMemo(() => {
    const rawByRefined = new Map(
      materials
        .filter((m) => m.refines_to_uuid !== null)
        .map((m) => [m.refines_to_uuid!, m.uuid]),
    );
    return (m: MaterialRow): number[] => {
      const uuids = new Set([m.uuid, rawByRefined.get(m.uuid)].filter(Boolean));
      return allTiers
        .filter((t) => uuids.has(t.material_uuid))
        .map((t) => t.quality_value)
        .sort((a, b) => b - a);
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

  const buyValidated = useMemo(() => {
    const lines: BuyLine[] = [];
    let incomplete = 0;
    for (const r of buyRows) {
      const touched = r.material !== null || r.query !== '' || r.qty !== '' || r.price !== '';
      if (!touched) continue;
      const qty = Number(r.qty);
      const price = Number(r.price);
      const tiers = r.material ? tiersFor(r.material) : [];
      const qualityOk =
        tiers.length === 0 ? r.quality === 'na' : tiers.includes(Number(r.quality));
      if (r.material === null || !qualityOk || !(qty > 0) || r.price === '' || !(price >= 0)) {
        incomplete += 1;
        continue;
      }
      lines.push({
        material_uuid: r.material.uuid,
        item_uuid: null,
        quality: r.quality === 'na' ? null : Number(r.quality),
        quantity: qty,
        unit: 'scu',
        unitPrice: price,
      });
    }
    return { lines, incomplete };
  }, [buyRows, tiersFor]);

  const buyTotal = buyValidated.lines.reduce(
    (acc, l) => acc + Math.round(l.quantity * l.unitPrice),
    0,
  );
  const canBuy =
    buyLocation !== null &&
    buyValidated.lines.length > 0 &&
    buyValidated.incomplete === 0 &&
    !busy;

  const submitBuy = async () => {
    if (!buyLocation) return;
    setBusy(true);
    setError(null);
    try {
      await buy.mutateAsync({
        facility, peerHandle: peer.trim(), locationUuid: buyLocation.uuid,
        recordedBuild, lines: buyValidated.lines,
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
                onClick={() => setFacility(f)}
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
              {sellRows.map((r) => {
                const t = takes[r.id] ?? { take: '', price: '' };
                const badTake = t.take !== '' && !(Number(t.take) > 0 && Number(t.take) <= r.available);
                const badPrice = t.take !== '' && (t.price === '' || !(Number(t.price) >= 0));
                return (
                  <div key={r.id} className={styles.stockRow}>
                    <span className={styles.stockName}>
                      {subjectName(r.materialUuid, r.itemUuid)}
                      {r.quality !== null && <span className={styles.q}>q{r.quality}</span>}
                    </span>
                    <span className={styles.avail}>
                      {r.unit === 'scu' ? `${r.available.toFixed(2)} SCU` : `×${r.available}`}
                    </span>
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
                                : prefillPrice(r.materialUuid, r.itemUuid, r.quality),
                          },
                        }))
                      }
                    />
                    <input
                      className={badPrice ? styles.inputBad : styles.input}
                      placeholder="aUEC/u"
                      inputMode="numeric"
                      value={t.price}
                      onChange={(e) =>
                        setTakes((ts) => ({ ...ts, [r.id]: { ...t, price: e.target.value } }))
                      }
                    />
                  </div>
                );
              })}
            </div>

            <footer className={styles.foot}>
              {error && <span className={styles.error}>{error}</span>}
              {sellInvalid > 0 && (
                <span className={styles.warn}>
                  {sellInvalid} row{sellInvalid > 1 ? 's' : ''} invalid
                </span>
              )}
              <span className={styles.dealTotal}>
                {sellTotal > 0 ? `${sellTotal.toLocaleString('en-US')} aUEC` : ''}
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
              {locationPicker(buyLocation, setBuyLocation, buyLocQuery, setBuyLocQuery, 'Deliver to…')}
            </div>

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
                                materials,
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
                            quality: tiersFor(m).length === 0 ? 'na' : '',
                          })
                        }
                        renderHit={(m) => displayMaterialName(m.name)}
                      />
                    )}
                    <select
                      className={styles.quality}
                      disabled={r.material === null || tiers.length === 0}
                      value={r.quality}
                      onChange={(e) => patchBuy(r.id, { quality: e.target.value })}
                    >
                      {tiers.length === 0 ? (
                        <option value="na">q: n/a</option>
                      ) : (
                        <>
                          <option value="">q…</option>
                          {tiers.map((t) => (
                            <option key={t} value={t}>
                              q{t}
                            </option>
                          ))}
                        </>
                      )}
                    </select>
                    <input
                      className={styles.input}
                      placeholder="SCU"
                      inputMode="decimal"
                      value={r.qty}
                      onChange={(e) => patchBuy(r.id, { qty: e.target.value })}
                    />
                    <input
                      className={styles.input}
                      placeholder="aUEC/u"
                      inputMode="numeric"
                      value={r.price}
                      onChange={(e) => patchBuy(r.id, { price: e.target.value })}
                    />
                  </div>
                );
              })}
            </div>

            <footer className={styles.foot}>
              {error && <span className={styles.error}>{error}</span>}
              {buyValidated.incomplete > 0 && (
                <span className={styles.warn}>
                  {buyValidated.incomplete} row{buyValidated.incomplete > 1 ? 's' : ''} incomplete
                </span>
              )}
              <span className={styles.dealTotal}>
                {buyTotal > 0 ? `${buyTotal.toLocaleString('en-US')} aUEC` : ''}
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
