/**
 * Patch watch (052), the writer — migration 00100 and one tick against
 * a fake forum built from the real samples. Own isolated pg database.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { applyMigrations, makePool } from '../src/db.ts';
import { pollUexVersion, runPatchWatch, type Forum } from '../src/patchwatch-run.ts';
import type { ForumThread, ThreadBody } from '../src/patchwatch.ts';

const MIGRATIONS = fileURLToPath(new URL('../../../supabase/migrations', import.meta.url));
const TEST_DB = 'bosun_patchwatch_test';
const fixture = (name: string) =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url)), 'utf8'));
const THREADS: ForumThread[] = fixture('spectrum-threads.json').threads;
const OPENINGS: (ThreadBody & { slug: string })[] = fixture('spectrum-live-openings.json').threads;

const STAFF = { meta: { badges: [{ name: 'Developer' }] } };
const LIVE_5: ForumThread = {
  id: '590000', slug: 'star-citizen-alpha-5-0-live-release-notes',
  subject: 'Star Citizen Alpha 5.0 LIVE Release Notes',
  time_created: Date.parse('2026-12-17T16:00:00Z') / 1000, member: STAFF,
};
const body = (...lines: string[]): ThreadBody => ({
  content_blocks: [{ type: 'text', data: { blocks: lines.map((text) => ({ text })) } }],
});
const RELEASED_5 = body(
  'Star Citizen Alpha Patch 5.0 LIVE',
  'Alpha Patch 5.0 has now been released onto the LIVE Environment! Launcher should now show: VERSION 5.0.0-LIVE.1825000.',
  'Important Build Info',
  'Long Term Persistence: Not Preserved',
  'Starting aUEC: 20,000',
);

/** a forum that serves these threads and bodies, counting its calls */
function forum(threads: ForumThread[], bodies: Record<string, ThreadBody> = {}) {
  const calls = { threads: 0, body: 0 };
  const f: Forum = {
    async threads() { calls.threads += 1; return threads; },
    async body(slug) { calls.body += 1; return bodies[slug] ?? {}; },
  };
  return { f, calls };
}

let pool: ReturnType<typeof makePool>;

beforeAll(async () => {
  const adminUrl = process.env.DATABASE_URL;
  if (!adminUrl) throw new Error('DATABASE_URL is not set');
  const admin = makePool(adminUrl);
  await admin.query(`drop database if exists ${TEST_DB} with (force)`);
  await admin.query(`create database ${TEST_DB}`);
  await admin.end();
  pool = makePool(adminUrl.replace(/\/[^/]+$/, `/${TEST_DB}`));
  await applyMigrations(pool, MIGRATIONS);
});

afterAll(async () => {
  await pool.end();
});

beforeEach(async () => {
  await pool.query('delete from patch_cycle');
  await pool.query('delete from pu_versions');
  await pool.query(`insert into pu_versions (version, seen_at) values ('4.10.3', '2026-11-13T00:06:00Z')`);
});

const cycleRows = async () =>
  (await pool.query('select * from patch_cycle order by version_key')).rows;
const liveRows = async () =>
  (await pool.query('select version, source from pu_versions order by seen_at')).rows;

it('a quiet tick: 5.0 in PTU is on the calendar, nothing is declared, no body is fetched', async () => {
  const { f, calls } = forum(THREADS);
  const res = await runPatchWatch(pool, f, new Date('2026-12-10T12:00:00Z'));
  expect(res).toMatchObject({ knownLive: '4.10.3', released: null, candidate: null, rcOpen: false, changed: 1 });
  expect(calls).toEqual({ threads: 1, body: 0 });
  const [row] = await cycleRows();
  expect(row).toMatchObject({
    version_key: '5', version: '5.0', channel: 'PTU', audience: 'all-waves', rc: null,
    build: '13392454', builds: 17, candidate_since: null, released_at: null, ltp: null,
    thread_url:
      'https://robertsspaceindustries.com/spectrum/community/SC/forum/190048/thread/star-citizen-alpha-5-0-ptu-patch-notes-9',
  });
  expect(await liveRows()).toEqual([{ version: '4.10.3', source: 'uex' }]);
});

it('the same news twice writes once: the tick rate is not a write rate', async () => {
  const { f } = forum(THREADS);
  await runPatchWatch(pool, f, new Date('2026-12-10T12:00:00Z'));
  const second = await runPatchWatch(pool, f, new Date('2026-12-10T12:10:00Z'));
  expect(second.changed).toBe(0);
  expect((await cycleRows())[0].updated_at.toISOString()).toBe('2026-12-10T12:00:00.000Z');
});

it('a long PTU scrolls its first builds off the page: the count and the since-date hold', async () => {
  await runPatchWatch(pool, forum(THREADS).f, new Date('2026-12-10T12:00:00Z'));
  const newestFive = THREADS.filter((t) => / 5\.0 PTU Patch Notes/.test(t.subject))
    .sort((x, y) => y.time_created - x.time_created).slice(0, 5);
  const res = await runPatchWatch(pool, forum(newestFive).f, new Date('2026-12-10T12:10:00Z'));
  expect(res.changed).toBe(0);
  const [row] = await cycleRows();
  expect(row.builds).toBe(17);
  expect(row.ptu_since.toISOString().slice(0, 10)).toBe('2026-11-13');
});

it('a release: the LIVE title and its own opening agree — recorded once, with the persistence line', async () => {
  const { f, calls } = forum([...THREADS, LIVE_5], { [LIVE_5.slug]: RELEASED_5 });
  await runPatchWatch(pool, forum(THREADS).f, new Date('2026-12-17T15:50:00Z'));
  const at = new Date('2026-12-17T16:05:00Z');
  const res = await runPatchWatch(pool, f, at);
  expect(res.released).toBe('5.0.0'); // the launcher's spelling, as UEX has it
  expect(calls.body).toBe(1);
  expect(await liveRows()).toEqual([
    { version: '4.10.3', source: 'uex' },
    { version: '5.0.0', source: 'spectrum' },
  ]);
  const [row] = await cycleRows();
  expect(row).toMatchObject({
    channel: 'LIVE', ltp: 'Not Preserved', candidate_since: null,
    live_thread_url:
      'https://robertsspaceindustries.com/spectrum/community/SC/forum/190048/thread/star-citizen-alpha-5-0-live-release-notes',
  });
  expect(row.released_at.toISOString()).toBe(at.toISOString());
  // the next tick: 5.0.0 is the known version, nothing is in flight, nothing moves
  const next = await runPatchWatch(pool, f, new Date('2026-12-17T16:15:00Z'));
  expect(next).toMatchObject({ knownLive: '5.0.0', released: null, candidate: null, changed: 0 });
  expect((await liveRows()).length).toBe(2);
});

it('a LIVE title its thread does not confirm stays a candidate — and keeps its first-seen time', async () => {
  const unconfirmed = body('Star Citizen Alpha Patch 5.0', 'Notes are being prepared.');
  const { f } = forum([...THREADS, LIVE_5], { [LIVE_5.slug]: unconfirmed });
  const first = await runPatchWatch(pool, f, new Date('2026-12-17T16:05:00Z'));
  expect(first).toMatchObject({ released: null, candidate: { version: '5.0' } });
  const second = await runPatchWatch(pool, f, new Date('2026-12-17T16:15:00Z'));
  expect(second.candidate?.since.toISOString()).toBe('2026-12-17T16:05:00.000Z');
  expect(await liveRows()).toEqual([{ version: '4.10.3', source: 'uex' }]);
  expect((await cycleRows())[0]).toMatchObject({ channel: 'PTU' });
  // once the body says so, the same candidate becomes the release
  const done = await runPatchWatch(
    pool, forum([...THREADS, LIVE_5], { [LIVE_5.slug]: RELEASED_5 }).f, new Date('2026-12-17T16:25:00Z'),
  );
  expect(done.released).toBe('5.0.0');
});

it('history replayed on real data: 4.10.3 is declared from its real thread, minutes after it was posted', async () => {
  await pool.query('delete from pu_versions');
  await pool.query(`insert into pu_versions (version, seen_at) values ('4.10.2', '2026-10-09T16:05:00Z')`);
  const posted = Date.parse('2026-11-12T15:17:00Z');
  const then = THREADS.filter((t) => t.time_created * 1000 <= posted + 60_000);
  const real = Object.fromEntries(OPENINGS.map((o) => [o.slug, o]));
  const res = await runPatchWatch(pool, forum(then, real).f, new Date(posted + 5 * 60_000));
  expect(res.released).toBe('4.10.3');
  expect((await cycleRows()).find((r) => r.version_key === '4.10.3')).toMatchObject({
    channel: 'LIVE', ltp: 'Preserved', rc: 1,
  });
  // 5.0's wave-1 builds are not there yet on Nov 12; nothing else is declared
  expect((await liveRows()).map((r) => r.version)).toEqual(['4.10.2', '4.10.3']);
});

it('pu_versions holds one spelling per patch, whoever writes second', async () => {
  await pool.query(`insert into pu_versions (version, source) values ('5.0.0', 'spectrum')`);
  // the GitHub cron's exact statement, with UEX's own spelling and with a shorter one
  await pool.query(`insert into pu_versions (version) values ('5.0.0') on conflict (version) do nothing`);
  await pool.query(`insert into pu_versions (version) values ('5.0') on conflict (version) do nothing`);
  await pool.query(`insert into pu_versions (version) values ('5') on conflict (version) do nothing`);
  expect(await liveRows()).toEqual([
    { version: '4.10.3', source: 'uex' },
    { version: '5.0.0', source: 'spectrum' },
  ]);
  // a real point release is a new patch
  await pool.query(`insert into pu_versions (version) values ('5.0.1')`);
  expect((await liveRows()).map((r) => r.version)).toEqual(['4.10.3', '5.0.0', '5.0.1']);
});

it('the UEX poll is the second opinion: records a new version, shrugs at a known one, refuses junk', async () => {
  const uex = (live: unknown) =>
    (async () => new Response(JSON.stringify({ status: 'ok', data: { live, ptu: '5.0.0' } }))) as unknown as typeof fetch;
  expect(await pollUexVersion(pool, 't', uex('4.10.3'))).toEqual({ live: '4.10.3', recorded: false });
  expect(await pollUexVersion(pool, 't', uex('5.0.0'))).toEqual({ live: '5.0.0', recorded: true });
  await expect(pollUexVersion(pool, 't', uex("5.0'; drop table pu_versions; --"))).rejects.toThrow(/suspicious/);
  expect(await liveRows()).toEqual([
    { version: '4.10.3', source: 'uex' },
    { version: '5.0.0', source: 'uex' },
  ]);
});

it('patch_cycle is public to read and closed to write for visitors and members', async () => {
  await runPatchWatch(pool, forum(THREADS).f);
  for (const role of ['anon', 'authenticated']) {
    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query(`set local role ${role}`);
      expect((await client.query('select version from patch_cycle')).rows).toEqual([{ version: '5.0' }]);
      await expect(client.query(`update patch_cycle set channel = 'LIVE'`)).rejects.toThrow(/permission denied/);
    } finally {
      await client.query('rollback');
      client.release();
    }
  }
});
