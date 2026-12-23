/**
 * Logistics (feature 007): the transits grid — cargo on the move, not
 * safely stored anywhere. Complete merges cargo into holdings at the
 * destination; Discard marks the transit lost (kept as history).
 * 069: a transit under way can be amended — unload at a stop (all or
 * part), load more from any place, head somewhere else.
 */
import { useMemo, useState } from 'react';
import { BoxesStrip } from '@/components/EditHoldingsDialog/BoxGlyphs';
import { LocationPicker } from '@/components/LocationPicker/LocationPicker';
import { useGameVersion } from '@/app/gameVersion';
import { useHoldingBoxes } from '@/lib/api/boxes';
import { useCurrentLocationUuid } from '@/lib/api/logbook';
import {
  useCompleteTransit,
  useLoseTransit,
  useRedirectTransit,
  useTransits,
  type Transit,
} from '@/lib/api/logistics';
import { displayMaterialName } from '@/lib/elementCodes';
import { formatQty } from '@/lib/quantity';
import type { HoldingRow, TransitCargoRow } from '@/types/materials';
import type { ItemRow, LocationRow, MaterialRow } from '@/types/crafting';
import { NewTransitDialog } from './NewTransitDialog';
import { TransitUnloadDialog } from './TransitUnloadDialog';
import styles from './LogisticsView.module.scss';

const MEANS_LABEL = { personal: 'personal storage', ship: 'ship' } as const;
const CLOSED_SHOWN = 8;

export function LogisticsView({
  holdings,
  locationsByUuid,
  storageLocations,
  materialsByUuid,
  items,
}: {
  holdings: HoldingRow[];
  locationsByUuid: Map<string, LocationRow>;
  storageLocations: LocationRow[];
  materialsByUuid: Map<string, MaterialRow>;
  items: ItemRow[];
}) {
  const { data: transits = [], isPending } = useTransits();
  const boxes = useHoldingBoxes().data;
  const complete = useCompleteTransit();
  const lose = useLoseTransit();
  const [discardFor, setDiscardFor] = useState<number | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  // 069: amending a transit under way
  const redirect = useRedirectTransit();
  const [unloadFor, setUnloadFor] = useState<number | null>(null);
  const [loadFor, setLoadFor] = useState<number | null>(null);
  const [rerouteFor, setRerouteFor] = useState<number | null>(null);
  const [amendError, setAmendError] = useState<string | null>(null);
  // where the logbook last saw the player: a pre-set for the place pickers
  const here = useCurrentLocationUuid(useGameVersion().selected?.id ?? null);

  const itemsByUuid = useMemo(() => new Map(items.map((i) => [i.uuid, i])), [items]);
  const cargoName = (c: TransitCargoRow): string =>
    c.material_uuid
      ? displayMaterialName(materialsByUuid.get(c.material_uuid)?.name ?? '(unknown)')
      : (itemsByUuid.get(c.item_uuid ?? '')?.name ?? '(unknown)');

  const active = transits.filter((t) => t.status === 'in_transit');
  const closed = transits.filter((t) => t.status !== 'in_transit');

  const locName = (uuid: string) => locationsByUuid.get(uuid)?.name ?? '(unknown)';

  const renderCargo = (t: Transit) => (
    <div className={styles.cargo}>
      {t.cargo.map((c) => (
        <span key={c.id} className={styles.cargoChip}>
          {cargoName(c)}
          {c.quality !== null && <span className={styles.q}>q{c.quality}</span>}
          <span className={styles.qty}>
            {c.unit === 'scu' ? `${formatQty(Number(c.quantity))} SCU` : `×${Number(c.quantity)}`}
          </span>
          {c.boxes.length > 0 && (
            <span className={styles.cargoBoxes}>
              <BoxesStrip boxes={c.boxes} />
            </span>
          )}
        </span>
      ))}
    </div>
  );

  return (
    <section className={styles.panel}>
      <div className={styles.head}>
        <h3 className={styles.title}>In transit</h3>
        <button className={styles.newBtn} onClick={() => setDialogOpen(true)}>
          + New transit
        </button>
      </div>

      {isPending && <p className={styles.hint}>loading transits…</p>}
      {!isPending && active.length === 0 && (
        <p className={styles.hint}>
          Nothing on the move. Start a transit here, or send refined
          materials into one straight from a refinery order.
        </p>
      )}

      {active.map((t) => (
        <div key={t.id} className={styles.transit}>
          <div className={styles.transitHead}>
            <span className={styles.started} title={new Date(t.started_at).toLocaleString()}>
              {new Date(t.started_at).toLocaleDateString()}
            </span>
            <span className={styles.transport}>
              {MEANS_LABEL[t.means]}
              {t.carrier && <span className={styles.carrier}>{t.carrier}</span>}
            </span>
            <span className={styles.route}>
              {locName(t.origin_uuid)} <span className={styles.arrow}>→</span>{' '}
              {locName(t.destination_uuid)}
            </span>
            {rerouteFor === t.id ? (
              <span className={styles.reroute}>
                <LocationPicker
                  locations={storageLocations}
                  picked={null}
                  placeholder="New destination…"
                  onPick={(l) => {
                    if (!l) return;
                    setAmendError(null);
                    redirect.mutate(
                      { transitId: t.id, destinationUuid: l.uuid },
                      { onError: (e) => setAmendError((e as Error).message) },
                    );
                    setRerouteFor(null);
                  }}
                />
                <button className={styles.cancel} title="keep the destination" onClick={() => setRerouteFor(null)}>
                  ✕
                </button>
              </span>
            ) : discardFor === t.id ? (
              <span className={styles.discardConfirm}>
                <span className={styles.discardWarn}>
                  Cargo lost? The transit is kept as loss history.
                </span>
                <button
                  className={styles.discardBtn}
                  disabled={lose.isPending}
                  onClick={() => {
                    lose.mutate(t.id);
                    setDiscardFor(null);
                  }}
                >
                  Discard
                </button>
                <button className={styles.cancel} onClick={() => setDiscardFor(null)}>
                  ✕
                </button>
              </span>
            ) : (
              <span className={styles.actions}>
                <button
                  className={styles.completeBtn}
                  disabled={complete.isPending}
                  title={`Cargo arrives into holdings at ${locName(t.destination_uuid)}`}
                  onClick={() => complete.mutate(t)}
                >
                  Complete
                </button>
                <button
                  className={styles.amendBtn}
                  title="leave cargo at a stop — all of it or part; the rest stays in transit"
                  onClick={() => setUnloadFor(t.id)}
                >
                  Unload…
                </button>
                <button
                  className={styles.amendBtn}
                  title="take more aboard, from any place you hold stock"
                  onClick={() => setLoadFor(t.id)}
                >
                  Load…
                </button>
                <button
                  className={styles.amendBtn}
                  title="head somewhere else with the same cargo"
                  onClick={() => setRerouteFor(t.id)}
                >
                  Reroute…
                </button>
                <button
                  className={styles.discardTrigger}
                  title="Cargo lost — keep the transit as loss history"
                  onClick={() => setDiscardFor(t.id)}
                >
                  Discard…
                </button>
              </span>
            )}
          </div>
          {renderCargo(t)}
        </div>
      ))}
      {amendError && <p className={styles.amendError}>{amendError}</p>}

      {closed.length > 0 && (
        <>
          <h4 className={styles.historyTitle}>History</h4>
          {closed.slice(0, CLOSED_SHOWN).map((t) => (
            <div key={t.id} className={styles.closed}>
              <div className={styles.transitHead}>
                <span
                  className={styles.started}
                  title={new Date(t.started_at).toLocaleString()}
                >
                  {new Date(t.started_at).toLocaleDateString()}
                </span>
                <span className={t.status === 'lost' ? styles.lostTag : styles.doneTag}>
                  {t.status === 'lost' ? 'lost' : 'delivered'}
                </span>
                <span className={styles.transport}>
                  {MEANS_LABEL[t.means]}
                  {t.carrier && <span className={styles.carrier}>{t.carrier}</span>}
                </span>
                <span className={styles.route}>
                  {locName(t.origin_uuid)} <span className={styles.arrow}>→</span>{' '}
                  {locName(t.destination_uuid)}
                </span>
              </div>
              {renderCargo(t)}
            </div>
          ))}
          {closed.length > CLOSED_SHOWN && (
            <p className={styles.hint}>
              {closed.length - CLOSED_SHOWN} older closed transit
              {closed.length - CLOSED_SHOWN > 1 ? 's' : ''} not shown
            </p>
          )}
        </>
      )}

      {(() => {
        const t = active.find((x) => x.id === unloadFor);
        return t ? (
          <TransitUnloadDialog
            transit={t}
            storageLocations={storageLocations}
            currentLocationUuid={here}
            cargoName={cargoName}
            onClose={() => setUnloadFor(null)}
          />
        ) : null;
      })()}
      {(() => {
        const t = active.find((x) => x.id === loadFor);
        return t ? (
          <NewTransitDialog
            holdings={holdings}
            storageLocations={storageLocations}
            materialsByUuid={materialsByUuid}
            itemsByUuid={itemsByUuid}
            boxes={boxes}
            into={t}
            currentLocationUuid={here}
            onClose={() => setLoadFor(null)}
          />
        ) : null;
      })()}
      {dialogOpen && (
        <NewTransitDialog
          holdings={holdings}
          storageLocations={storageLocations}
          materialsByUuid={materialsByUuid}
          itemsByUuid={itemsByUuid}
          boxes={boxes}
          onClose={() => setDialogOpen(false)}
        />
      )}
    </section>
  );
}
