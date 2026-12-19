/**
 * Copy ONE player's data from one database into another — the owner's
 * own account, production → dev (src/transferUserData.ts has the
 * rules: what travels, what never does, how keys are repointed).
 *
 * Run it through bin/pull-my-data.sh, which reads the two connection
 * files on the host and fixes the direction. Directly, in the tools
 * container:
 *
 *   docker compose run --rm --no-deps \
 *     -e SOURCE_DATABASE_URL -e TARGET_DATABASE_URL \
 *     tools npx tsx scripts/transfer-user-data.mts --from <who> [--to <who>] [--apply]
 *
 *   --from, --to   a handle or an account id; --to defaults to --from
 *                  (the same handle on both sides)
 *   --email        instead of both: the sign-in address, looked up on
 *                  each side
 *   --apply        keep the result. Without it the whole copy is run
 *                  and rolled back — a rehearsal that prints the same
 *                  table.
 *
 * The player's rows on the target are REPLACED. Both connections must
 * be owner connections (the copy reads and writes past row security).
 */
import type pg from 'pg';
import { makePool } from '../src/db.ts';
import { transferUserData } from '../src/transferUserData.ts';

const args = process.argv.slice(2);
const value = (flag: string): string | undefined => {
  const at = args.indexOf(flag);
  return at === -1 ? undefined : args[at + 1];
};
const apply = args.includes('--apply');
const email = value('--email') ?? process.env.TRANSFER_EMAIL;
const from = value('--from');
const to = value('--to') ?? from;

const sourceUrl = process.env.SOURCE_DATABASE_URL;
const targetUrl = process.env.TARGET_DATABASE_URL;
const fail = (message: string): never => {
  console.error(`[transfer] ${message}`);
  process.exit(1);
};
if (!sourceUrl || !targetUrl) fail('SOURCE_DATABASE_URL and TARGET_DATABASE_URL are required');
if (sourceUrl === targetUrl) fail('source and target are the same database — refusing');
if (!email && !from) fail('say whose data: --from <handle or id> [--to <handle or id>], or --email <address>');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function resolve(pool: pg.Pool, label: string, who: string | undefined): Promise<string> {
  const found = email
    ? await pool.query<{ id: string }>('select id from auth.users where lower(email) = lower($1)', [email])
    : UUID.test(who!)
      ? await pool.query<{ id: string }>('select id from public.users where id = $1', [who])
      : await pool.query<{ id: string }>('select id from public.users where handle = $1', [who]);
  if (found.rowCount !== 1) {
    fail(`${label}: expected exactly one account for ${email ? 'that address' : `"${who}"`}, found ${found.rowCount}` +
      (label === 'target' ? ' — sign in there once first, or name the account with --to' : ''));
  }
  return found.rows[0].id;
}

const source = makePool(sourceUrl);
const target = makePool(targetUrl);
try {
  const sourceUser = await resolve(source, 'source', from);
  const targetUser = await resolve(target, 'target', to);
  const report = await transferUserData(source, target, { sourceUser, targetUser, apply });

  const shown = report.tables.filter((t) => t.removed + t.copied + t.skipped > 0);
  const width = Math.max(5, ...shown.map((t) => t.table.length));
  console.log(`${'table'.padEnd(width)}  ${'copied'.padStart(7)}  ${'replaced'.padStart(8)}  ${'left behind'.padStart(11)}`);
  for (const t of shown) {
    console.log(`${t.table.padEnd(width)}  ${String(t.copied).padStart(7)}  ${String(t.removed).padStart(8)}  ${String(t.skipped || '').padStart(11)}`);
  }
  const total = report.tables.reduce((n, t) => n + t.copied, 0);
  console.log(`\nnever copied: ${report.never.join(', ')}`);
  console.log(
    report.applied
      ? `\n[transfer] done — ${total} rows now on the target`
      : `\n[transfer] rehearsal only — ${total} rows would be copied; nothing was kept. Add --apply to keep it.`,
  );
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
} finally {
  await source.end();
  await target.end();
}
