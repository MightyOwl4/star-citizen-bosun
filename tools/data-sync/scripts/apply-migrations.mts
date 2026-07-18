/**
 * Out-of-band migration runner: apply supabase/migrations/*.sql to
 * DATABASE_URL without running a sync. Process rule (2026-07-18): new
 * migrations go to hosted immediately when written — the sync's
 * --apply-migrations only lands after its ~15-minute fetch phase.
 *
 * Usage (tools container):
 *   docker compose run --rm --no-deps -e DATABASE_URL tools npm run migrate
 */
import { applyMigrations, makePool } from '../src/db.ts';

const pool = makePool();
await applyMigrations(pool, new URL('../../../supabase/migrations', import.meta.url).pathname);
const applied = await pool.query('select name from _migrations order by name');
console.log(`[migrate] up to date — ${applied.rowCount} applied, latest:`);
for (const row of applied.rows.slice(-3)) console.log(`  ${row.name}`);
await pool.end();
