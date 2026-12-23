/**
 * Pending actions (feature 058): trades the logbook saw and Bosun
 * proposes — a quiet count that opens a short list. Nothing pops up
 * and nothing is recorded until the player saves the trade form.
 * `chip` sits in the header and is absent when nothing is pending;
 * `line` sits on the Trade page and also keeps the dismissed ones
 * reachable.
 */
import { useEffect, useRef, useState } from 'react';
import { useGameVersion } from '@/app/gameVersion';
import { useMaterials } from '@/lib/api/crafting';
import { usePlaceNames } from '@/lib/api/logbook';
import { useDismissPendingAction, usePendingActions, type PendingTrade } from '@/lib/api/pendingActions';
import { displayMaterialName } from '@/lib/elementCodes';
import { placeName } from '@/lib/logbook';
import { formatQty } from '@/lib/quantity';
import { PendingTradeDialog } from '@/pages/PendingTradeDialog';
import styles from './PendingActions.module.scss';

const when = (iso: string): string => `${iso.slice(5, 10)} ${iso.slice(11, 16)}`;

export function PendingActions({ variant }: { variant: 'chip' | 'line' }) {
  const { pending, dismissed } = usePendingActions();
  const dismiss = useDismissPendingAction();
  const [open, setOpen] = useState(false);
  const [showDismissed, setShowDismissed] = useState(false);
  const [recording, setRecording] = useState<PendingTrade | null>(null);
  // 068: the one being recorded is a gift, not a purchase
  const [recordingGift, setRecordingGift] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const shown = variant === 'chip' ? pending.length > 0 : pending.length + dismissed.length > 0;
  const { data: names = {} } = usePlaceNames(shown);
  const versionId = useGameVersion().selected?.id ?? null;
  const { data: materials = [] } = useMaterials(shown && open ? versionId : null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', key);
    };
  }, [open]);

  if (!shown && recording === null) return null;

  const material = (uuid: string): string =>
    displayMaterialName(materials.find((m) => m.uuid === uuid)?.name ?? 'a commodity');
  const place = (a: PendingTrade): string =>
    placeName(a.placeCode, names) || a.shop.replace(/_/g, ' ') || (a.kind === 'player' ? 'an unknown place' : 'a terminal');
  const money = (a: PendingTrade): string => `${Math.round(a.total).toLocaleString('en-US')} aUEC`;
  const words = (a: PendingTrade): string =>
    a.kind === 'player'
      ? `${a.direction === 'sell' ? 'Received' : 'Sent'} ${money(a)}${
          a.counterparty ? ` ${a.direction === 'sell' ? 'from' : 'to'} ${a.counterparty}` : ''
        }${a.eventIds.length > 1 ? ` in ${a.eventIds.length} transfers` : ''}`
      : `${a.direction === 'sell' ? 'Sold' : 'Bought'} ${formatQty(a.scu ?? 0)} SCU of ${material(a.materialUuid ?? '')} for ${money(a)}`;
  const count = pending.length;
  const label =
    variant === 'chip'
      ? `${count} pending`
      : `${count} pending from the logbook${dismissed.length > 0 ? ` · ${dismissed.length} dismissed` : ''}`;

  const row = (a: PendingTrade, wasDismissed: boolean) => (
    <li key={a.eventId} className={styles.row}>
      <span className={styles.what}>
        {words(a)}
        <span className={styles.meta}>
          {place(a)} · {when(a.at)} UTC
        </span>
      </span>
      {wasDismissed ? (
        <button
          type="button"
          className={styles.act}
          disabled={dismiss.isPending}
          onClick={() => dismiss.mutate({ eventIds: a.eventIds, restore: true })}
        >
          Restore
        </button>
      ) : (
        <>
          <button
            type="button"
            className={styles.primary}
            onClick={() => {
              setRecordingGift(false);
              setRecording(a);
              setOpen(false);
            }}
          >
            {a.kind === 'player' ? (a.direction === 'sell' ? 'Record sale…' : 'Record purchase…') : 'Record…'}
          </button>
          {/* 068: money sent to a player may have been a gift */}
          {a.kind === 'player' && a.direction === 'buy' && (
            <button
              type="button"
              className={styles.act}
              title="you gave this money away — it goes in the log as a donation, out of your trade figures"
              onClick={() => {
                setRecordingGift(true);
                setRecording(a);
                setOpen(false);
              }}
            >
              Record donation…
            </button>
          )}
          <button
            type="button"
            className={styles.act}
            disabled={dismiss.isPending}
            onClick={() => dismiss.mutate({ eventIds: a.eventIds })}
          >
            {a.kind === 'player' ? 'Not a trade' : 'Dismiss'}
          </button>
        </>
      )}
    </li>
  );

  return (
    <div ref={box} className={variant === 'chip' ? styles.chipBox : styles.lineBox}>
      {shown && (
        <button
          type="button"
          className={variant === 'chip' ? styles.chip : styles.line}
          aria-expanded={open}
          title="trades and aUEC transfers your logbook saw that are not in your trade log yet"
          onClick={() => setOpen((o) => !o)}
        >
          {label}
        </button>
      )}
      {open && shown && (
        <div className={styles.panel} role="dialog" aria-label="Pending actions">
          <p className={styles.lead}>
            Your logbook saw these: commodity trades, and aUEC moving between you and another player — a trade more
            often than not. Recording one opens the trade form with what is known filled in; nothing changes until you
            save it.
          </p>
          {pending.length > 0 ? (
            <ul className={styles.list}>{pending.map((a) => row(a, false))}</ul>
          ) : (
            <p className={styles.none}>Nothing pending.</p>
          )}
          {dismissed.length > 0 && (
            <>
              <button type="button" className={styles.disclose} onClick={() => setShowDismissed((s) => !s)}>
                {showDismissed ? 'Hide' : 'Show'} dismissed ({dismissed.length})
              </button>
              {showDismissed && <ul className={styles.list}>{dismissed.map((a) => row(a, true))}</ul>}
            </>
          )}
          {dismiss.error && <p className={styles.error}>{dismiss.error.message}</p>}
        </div>
      )}
      {recording && (
        <PendingTradeDialog
          action={recording}
          placeLabel={place(recording)}
          donate={recordingGift}
          onClose={() => setRecording(null)}
        />
      )}
    </div>
  );
}
