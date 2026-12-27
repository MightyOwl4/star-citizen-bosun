/**
 * In-place crafting refresh — `npm run sync:crafting [-- --channel LIVE]`.
 *
 * Reads crafting from the first source that answers (073: SCMDB, then
 * the wiki — `CRAFTING_SOURCES` changes the order) and replaces the
 * crafting of the latest complete version in one transaction: a
 * minute, and no wiki traffic when SCMDB answers. This is how crafting
 * moves to a new patch before the wiki has described it, and how a
 * re-dump within a build (recipe tweaks the build number never shows)
 * arrives. No source answering changes nothing.
 *
 * `--if-newer` is for the scheduled runs: it asks SCMDB's manifest
 * which build its files describe, and does nothing when the Catalog's
 * crafting already describes that build.
 */
import { parseArgs } from 'node:util';
import { makePool, refreshCrafting, type Channel } from '../src/db.ts';
import { craftingSourceOrder, readCrafting } from '../src/sources/craftingSource.ts';
import { scmdbCraftingSource } from '../src/sources/scmdbCrafting.ts';
import { wikiCraftingSource } from '../src/sources/wikiCrafting.ts';
import { fetchScmdbVersion } from '../src/scmdb.ts';

const { values: args } = parseArgs({
  options: {
    channel: { type: 'string', default: 'LIVE' },
    'if-newer': { type: 'boolean', default: false },
  },
});
const channel = args.channel as Channel;

const order = craftingSourceOrder();
if (args['if-newer'] && order[0] === 'scmdb') {
  const theirs = await fetchScmdbVersion(channel === 'PTU' ? 'ptu' : 'live');
  const check = makePool();
  try {
    const ours = await check.query(
      `select m.crafting_build from game_versions gv
         left join crafting_meta m on m.game_version_id = gv.id
        where gv.channel = $1 and gv.status = 'complete' order by gv.id desc limit 1`,
      [channel],
    );
    const have: string | null = ours.rows[0]?.crafting_build ?? null;
    if (theirs && have && theirs.toLowerCase() === have.toLowerCase()) {
      console.log(`[crafting] already on ${have} — nothing to do`);
      process.exit(0);
    }
    console.log(`[crafting] the Catalog's crafting describes ${have ?? '—'}, SCMDB ${theirs ?? 'cannot be asked'}`);
  } finally {
    await check.end();
  }
}
const wiki = wikiCraftingSource();
const data = await readCrafting(
  channel,
  order.map((n) => (n === 'scmdb' ? scmdbCraftingSource : wiki)),
);
if (!data) {
  console.error(`[crafting] no source could be read (${order.join(', ')}) — nothing changed`);
  process.exit(1);
}
console.log(
  `[crafting] ${data.source} ${data.build}: ${data.blueprints.length} blueprints, ${data.items.length} items, ` +
    (data.pools ? `${data.pools.length} reward pools` : 'no reward pools'),
);

const pool = makePool();
try {
  const r = await refreshCrafting(pool, channel, data);
  if (!r) {
    console.error(`[crafting] no complete ${channel} version to refresh`);
    process.exit(1);
  }
  console.log(`[crafting] version ${r.versionId} (${channel} ${r.build}): crafting ${r.craftingBefore ?? '—'} → ${r.craftingAfter}`);
  for (const [t, c] of Object.entries(r.counts)) {
    console.log(`  ${t.padEnd(28)} ${String(c.before).padStart(6)} → ${c.after}`);
  }
  const a = r.applied;
  console.log(`  blueprints: +${a.addedBlueprints.length} added, ${a.filtered} filtered out, ${a.removedBlueprints} gone from the source, ${a.droppedBlueprints} with no describable product`);
  console.log(`  items: +${a.addedItems.length} added ahead of the wiki`);
  console.log(`  given now ${a.states.now}, given earlier ${a.states.earlier}, no known source ${a.states.none}`);
  console.log(`  dropped: ${a.droppedOptions} options (${a.incomplete} blueprints incomplete), ${a.droppedItemStats} item stats, ${a.droppedBlacklist} blacklist`);
} finally {
  await pool.end();
}
