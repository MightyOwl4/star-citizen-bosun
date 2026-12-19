/**
 * The deletion log (00120), as one JSON document on stdout — the
 * hourly copy out of the database (COMMITMENT.md, "Your data", point
 * 6; docs/backup-runbook.md). Read with the sync's own connection,
 * which may select the log and nothing else of it.
 *
 * The whole log each time, not what is new: the table forgets rows
 * past 60 days by itself, so every copy is complete for every backup
 * that still exists (45 days), and losing one copy loses nothing.
 *
 *   docker compose -f docker-compose.harbor.yml run --rm -T harbor \
 *     npx tsx scripts/export-deletion-log.mts > deletion-log.json
 */
import { makePool } from '../src/db.ts';

const pool = makePool();
try {
  const { rows } = await pool.query(
    `select id, at, kind, user_id, subject from deletion_log order by id`,
  );
  process.stdout.write(JSON.stringify({ exported_at: new Date().toISOString(), rows }) + '\n');
} finally {
  await pool.end();
}
