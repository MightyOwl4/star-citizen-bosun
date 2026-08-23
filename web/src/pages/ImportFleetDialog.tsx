/**
 * Import-fleet dialog (feature 025): a StarJump FleetViewer export
 * (hangar.link → Export; the older fleetviewer.link wrote the same
 * file) read in the browser — nothing is sent
 * anywhere — previewed as matched / already-there / unmatched, then
 * added. Import-what-matches, report the rest.
 */
import { useEffect, useState } from 'react';
import { useAddShip, type FleetShip } from '@/lib/api/fleet';
import { parseStarJump, planFleetImport, type ImportPlan } from '@/lib/fleetImport';
import type { VehicleRow } from '@/types/crafting';
import base from './AddShipDialog.module.scss';
import styles from './ImportFleetDialog.module.scss';

export function ImportFleetDialog({
  vehicles,
  fleet,
  recordedBuild,
  onClose,
}: {
  vehicles: VehicleRow[];
  fleet: FleetShip[];
  recordedBuild: string;
  onClose: () => void;
}) {
  const add = useAddShip();
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<number | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const onFile = async (file: File | undefined) => {
    setPlan(null);
    setError(null);
    setDone(null);
    if (!file) return;
    setFileName(file.name);
    const parsed = parseStarJump(await file.text());
    if ('error' in parsed) {
      setError(parsed.error);
      return;
    }
    setPlan(planFleetImport(parsed.ships, vehicles, fleet));
  };

  const toAdd = plan?.add.reduce((n, a) => n + a.count, 0) ?? 0;

  const submit = async () => {
    if (!plan) return;
    setBusy(true);
    setError(null);
    let added = 0;
    try {
      for (const a of plan.add) {
        for (let i = 0; i < a.count; i += 1) {
          await add.mutateAsync({ vehicleUuid: a.vehicle.uuid, name: a.title, recordedBuild });
          added += 1;
        }
      }
      setDone(added);
      setPlan(null);
    } catch (e) {
      setError(`${(e as Error).message} — ${added} added before the error`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={base.overlay} onClick={onClose}>
      <div className={base.dialog} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <header className={base.head}>
          <h3 className={base.title}>Import fleet</h3>
          <button className={base.close} title="close" onClick={onClose}>
            ✕
          </button>
        </header>

        <p className={styles.guide}>
          On <strong>hangar.link</strong> open your fleet and use <strong>Export</strong> — it
          saves <code>STARJUMP_FleetViewer.json</code> (the StarJump format, also produced by the
          older fleetviewer.link). Pick that file here. It is read in your browser and never
          uploaded; only the ships it names are added to your fleet.
        </p>

        <label className={styles.fileRow}>
          <input
            type="file"
            accept=".json,application/json"
            className={styles.fileInput}
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
          <span className={styles.fileBtn}>Choose file…</span>
          <span className={styles.fileName}>{fileName ?? 'no file chosen'}</span>
        </label>

        {plan && (
          <div className={styles.preview}>
            <Section
              title={`Will add (${toAdd})`}
              empty="nothing new — every matched hull is already in your fleet"
              rows={plan.add.map((a) => ({
                key: `${a.vehicle.uuid}|${a.title}`,
                name: a.vehicle.name,
                note: [a.title, a.count > 1 ? `×${a.count}` : ''].filter(Boolean).join(' · '),
              }))}
            />
            {plan.present.length > 0 && (
              <Section
                title={`Already in your fleet (${plan.present.reduce((n, p) => n + p.count, 0)})`}
                rows={plan.present.map((p) => ({
                  key: p.vehicle.uuid,
                  name: p.vehicle.name,
                  note: p.count > 1 ? `×${p.count}` : '',
                }))}
              />
            )}
            {plan.unmatched.length > 0 && (
              <Section
                title={`Not imported (${plan.unmatched.length})`}
                tone="warn"
                rows={plan.unmatched.map((u, i) => ({
                  key: `${u.ship.shipSlug}|${i}`,
                  name: u.ship.label || u.ship.variantSlug || u.ship.shipSlug,
                  note: u.reason,
                }))}
              />
            )}
          </div>
        )}

        <footer className={base.foot}>
          <span className={base.footLeft}>
            <span className={base.tip}>
              only flyable hulls are known to Bosun — concept ships are reported, not added
            </span>
            {done !== null && (
              <span className={styles.done}>
                {done === 0 ? 'nothing to add' : `${done} ship${done === 1 ? '' : 's'} added`}
              </span>
            )}
          </span>
          {error && <span className={base.error}>{error}</span>}
          {done === null ? (
            <button className={base.submit} disabled={!plan || toAdd === 0 || busy} onClick={() => void submit()}>
              {busy ? 'Adding…' : `Add ${toAdd} ship${toAdd === 1 ? '' : 's'}`}
            </button>
          ) : (
            <button className={base.submit} onClick={onClose}>
              Done
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}

function Section({
  title,
  rows,
  empty,
  tone,
}: {
  title: string;
  rows: Array<{ key: string; name: string; note: string }>;
  empty?: string;
  tone?: 'warn';
}) {
  return (
    <section className={styles.section}>
      <h4 className={tone === 'warn' ? styles.sectionWarn : styles.sectionTitle}>{title}</h4>
      {rows.length === 0 ? (
        <p className={styles.empty}>{empty}</p>
      ) : (
        <ul className={styles.list}>
          {rows.map((r) => (
            <li key={r.key} className={styles.row}>
              <span>{r.name}</span>
              {r.note && <span className={styles.note}>{r.note}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
