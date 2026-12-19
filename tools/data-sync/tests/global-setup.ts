/**
 * Runs once, before any test file.
 *
 * Roles belong to the whole Postgres cluster, not to one database.
 * Every test file builds its own database and applies the migrations
 * there, and 00002 / 00016 create `anon` and `authenticated` with
 * "if not exists … create role". On a fresh cluster (CI) two files
 * starting together both saw "not there" and the slower one failed
 * with `Key (rolname)=(anon) already exists` — a red run that had
 * nothing to do with the change under test (2026-12-19).
 *
 * Creating both here, before the workers start, leaves the migrations
 * nothing to race for.
 */
import { makePool } from '../src/db.ts';

export default async function setup(): Promise<void> {
  if (!process.env.DATABASE_URL) return; // files that need a database say so themselves
  const pool = makePool();
  try {
    for (const role of ['anon', 'authenticated']) {
      await pool.query(
        `do $$ begin create role ${role} nologin; exception when duplicate_object then null; end $$`,
      );
    }
  } finally {
    await pool.end();
  }
}
