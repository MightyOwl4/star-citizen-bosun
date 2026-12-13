/**
 * The logbook's daily prune (056): history older than 90 days goes,
 * a batch per call, until the function answers 0. Runs on the harbor
 * box as `bosun_sync`, which holds EXECUTE on `logbook_prune` and
 * nothing on the tables — it cannot read an event.
 */
import type { Pool } from 'pg';

export const PRUNE_BATCH = 5000;
/** a ceiling per run, so one run can never spin: 2.5M rows a day is far past any real backlog */
export const PRUNE_MAX_BATCHES = 500;

export interface PruneResult {
  deleted: number;
  batches: number;
  /** true when the ceiling stopped the run with rows still to go */
  capped: boolean;
}

export async function pruneLogbook(
  pool: Pick<Pool, 'query'>,
  batch: number = PRUNE_BATCH,
  maxBatches: number = PRUNE_MAX_BATCHES,
): Promise<PruneResult> {
  let deleted = 0;
  let batches = 0;
  while (batches < maxBatches) {
    const r = await pool.query<{ n: number }>('select logbook_prune($1) as n', [batch]);
    const n = Number(r.rows[0]?.n ?? 0);
    batches += 1;
    deleted += n;
    if (n === 0) return { deleted, batches, capped: false };
  }
  return { deleted, batches, capped: true };
}
