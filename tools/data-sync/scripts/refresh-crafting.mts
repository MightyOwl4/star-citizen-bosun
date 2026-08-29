/**
 * In-place crafting refresh — `npm run sync:crafting [-- --channel LIVE]`.
 *
 * Pulls the scmdb dumps (public mirror first) and replaces the crafting
 * tables of the latest complete version in one transaction — a minute,
 * no wiki traffic. Catches scmdb re-dumps within a build (recipe tweaks
 * the wiki build number never reflects) without waiting for CI's next
 * wiki snapshot; also the fallback if the mirror ever lags.
 */
import { parseArgs } from 'node:util';
import { makePool, refreshCrafting, type Channel } from '../src/db.ts';
import { fetchScmdbCrafting } from '../src/scmdb.ts';

const { values: args } = parseArgs({
  options: { channel: { type: 'string', default: 'LIVE' } },
});
const channel = args.channel as Channel;

const scmdb = await fetchScmdbCrafting(channel === 'PTU' ? 'ptu' : 'live');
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
