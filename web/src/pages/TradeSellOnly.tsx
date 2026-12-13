/**
 * 058: a sale the logbook saw whose goods are not in Materials — the
 * trade is recorded alone, no stock is drawn. Its own component so the
 * trade dialog only reaches for this mutation when a pending action
 * needs it.
 */
import { useState } from 'react';
import { useRecordSellOnly } from '@/lib/api/trade';
import styles from './TradeDialog.module.scss';

export function SellOnly({
  prefill,
  locationUuid,
  recordedBuild,
  onDone,
}: {
  /** a commodity sale: its material, quantity and price are known */
  prefill: { eventId: number; at: string; materialUuid: string; scu: number; unitPrice: number };
  locationUuid: string | null;
  recordedBuild: string;
  onDone: () => void;
}) {
  const record = useRecordSellOnly();
  const [quality, setQuality] = useState('');
  const parsed = quality.trim() === '' ? null : Number(quality);
  const valid = parsed === null || (Number.isInteger(parsed) && parsed >= 0 && parsed <= 1000);

  return (
    <div className={styles.sellOnly}>
      <input
        aria-label="Quality sold (optional)"
        placeholder="quality"
        inputMode="numeric"
        value={quality}
        onChange={(e) => setQuality(e.target.value)}
      />
      <button
        type="button"
        disabled={!valid || record.isPending}
        title="adds the sale to the trade log; Materials is not touched"
        onClick={() =>
          record.mutate(
            {
              locationUuid,
              materialUuid: prefill.materialUuid,
              quality: parsed,
              scu: prefill.scu,
              unitPrice: prefill.unitPrice,
              recordedBuild,
              fromLogbook: { eventId: prefill.eventId, tradedAt: prefill.at },
            },
            { onSuccess: onDone },
          )
        }
      >
        Record without drawing stock
      </button>
      {record.error && <span className={styles.error}>{record.error.message}</span>}
    </div>
  );
}
