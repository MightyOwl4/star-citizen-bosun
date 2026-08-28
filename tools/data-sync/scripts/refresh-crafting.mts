/**
 * In-place crafting refresh — `npm run sync:crafting [-- --channel LIVE]`.
 *
 * scmdb's dumps sit behind a Cloudflare managed challenge for datacenter
 * ranges (GitHub runners, AWS…), so the scheduled wiki sync in CI can only
 * carry the previous build's crafting forward. This job runs from a
 * residential machine, pulls the dumps, and replaces the crafting tables
 * of the latest complete version in one transaction — a minute, no wiki
 * traffic. It also catches scmdb re-dumps within a build (recipe tweaks
 * the wiki build number never reflects).
 */
import { parseArgs } from 'node:util';
import { makePool, refreshCrafting, type Channel } from '../src/db.ts';
import { fetchScmdbCrafting } from '../src/scmdb.ts';

const { values: args } = parseArgs({
  options: { channel: { type: 'string', default: 'LIVE' } },
});
const channel = args.channel as Channel;

const scmdb = await fetchScmdbCrafting(undefined, channel === 'PTU' ? 'ptu' : 'live');
if (!scmdb) {
  console.error('[crafting] scmdb unreachable — nothing changed');
  process.exit(1);
}
console.log(`[crafting] scmdb dump ${scmdb.blueprints.version}: ${scmdb.blueprints.blueprints.length} blueprints, ${scmdb.items.items.length} items`);

const pool = makePool();
try {
  const r = await refreshCrafting(pool, channel, scmdb);
  if (!r) {
    console.error(`[crafting] no complete ${channel} version to refresh`);
    process.exit(1);
  }
  console.log(`[crafting] version ${r.versionId} (${channel} ${r.build}): scmdb ${r.scmdbBefore ?? '—'} → ${r.scmdbAfter}`);
  for (const [t, c] of Object.entries(r.counts)) {
    console.log(`  ${t.padEnd(24)} ${String(c.before).padStart(6)} → ${c.after}`);
  }
  const d = r.dropped;
  console.log(`  dropped: ${d.droppedBlueprints} bps, ${d.droppedOptions} options, ${d.droppedItemStats} item stats, ${d.droppedBlacklist} blacklist`);
} finally {
  await pool.end();
}
