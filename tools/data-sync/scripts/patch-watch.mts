/**
 * Patch watch, one tick (052): `npm run patch-watch`.
 *
 *   --probe [--known 4.10.3]   read the forum and print the cycle —
 *                              NO database. The first thing to run on
 *                              a new box: can this address read the
 *                              forum at all?
 *   (no flag)                  one real tick against DATABASE_URL.
 */
import { parseArgs } from 'node:util';
import { makePool } from '../src/db.ts';
import { AUDIENCE_LABEL, readCycle } from '../src/patchwatch.ts';
import { runPatchWatch, spectrumForum } from '../src/patchwatch-run.ts';

const { values } = parseArgs({
  options: { probe: { type: 'boolean', default: false }, known: { type: 'string' } },
});

const describe = (c: { version: string; audience: keyof typeof AUDIENCE_LABEL | null; rc: number | null; builds: number; build: string | null; live: unknown }) =>
  `${c.version}: ${c.live ? 'LIVE thread posted' : 'in PTU'}` +
  `${c.audience ? ` for ${AUDIENCE_LABEL[c.audience]}` : ''}` +
  `${c.rc ? ` · RC${c.rc}` : ''} · ${c.builds} builds${c.build ? ` · newest ${c.build}` : ''}`;

const forum = spectrumForum();

if (values.probe) {
  const threads = await forum.threads();
  const cycle = readCycle(threads, values.known ?? '0');
  console.log(`[patch-watch] forum reachable: ${threads.length} threads, ${cycle.classified} build threads`);
  console.log(`[patch-watch] newest: ${threads[0]?.subject ?? '(none)'}`);
  if (values.known) for (const c of cycle.inFlight) console.log(`[patch-watch] ${describe(c)}`);
  process.exit(0);
}

const pool = makePool();
try {
  const res = await runPatchWatch(pool, forum);
  console.log(`[patch-watch] known live: ${res.knownLive ?? '(none)'} · rows changed: ${res.changed}`);
  for (const c of res.inFlight) console.log(`[patch-watch] ${describe(c)}`);
  if (res.candidate) console.log(`[patch-watch] candidate ${res.candidate.version}, unconfirmed since ${res.candidate.since.toISOString()}`);
  if (res.released) console.log(`[patch-watch] RELEASED: ${res.released}`);
} finally {
  await pool.end();
}
