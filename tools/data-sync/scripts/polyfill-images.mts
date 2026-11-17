/**
 * Polyfill images a wiki sync lost: copy image_url (and the measured
 * dims for items) from an earlier complete version into a later one,
 * for every record the later version has WITHOUT an image and the
 * earlier one has WITH one. The wiki's per-record image data comes
 * and goes between builds (2026-11-13: 4.10.3 lost 19 ship images
 * 4.10.2 had, the L-22 among them); the sync carries images forward
 * since then (images.ts carryForwardImages), this repairs versions
 * written before it did.
 *
 * Dry run by default — prints what would change, per table, with
 * names. `--apply` writes, in one transaction.
 *
 *   docker compose run --rm --no-deps -e DATABASE_URL tools \
 *     npm run polyfill:images -- --from 21 --to 22 [--apply]
 */
import { parseArgs } from 'node:util';
import { makePool } from '../src/db.ts';
import { IMAGE_TABLES } from '../src/images.ts';

const { values: args } = parseArgs({
  options: {
    from: { type: 'string' },
    to: { type: 'string' },
    apply: { type: 'boolean', default: false },
  },
});
const from = Number(args.from);
const to = Number(args.to);
if (!Number.isInteger(from) || !Number.isInteger(to) || from >= to) {
  console.error('usage: --from <earlier version id> --to <later version id> [--apply]');
  process.exit(2);
}

const pool = makePool();
const client = await pool.connect();
try {
  const versions = await client.query(
    'select id, channel, build, status from game_versions where id = any($1) order by id',
    [[from, to]],
  );
  if (versions.rows.length !== 2) throw new Error(`versions ${from} and ${to} must both exist`);
  for (const v of versions.rows) console.log(`[polyfill] ${v.id}: ${v.channel} ${v.build} (${v.status})`);

  await client.query('begin');
  let total = 0;
  for (const table of IMAGE_TABLES) {
    const missing = await client.query(
      `select later.uuid, later.name, earlier.image_url
         from ${table} later
         join ${table} earlier on earlier.uuid = later.uuid and earlier.game_version_id = $2
        where later.game_version_id = $1
          and later.image_url is null
          and earlier.image_url is not null
        order by later.name`,
      [to, from],
    );
    console.log(`[polyfill] ${table}: ${missing.rows.length} to fill`);
    for (const r of missing.rows) console.log(`  ${r.name}`);
    total += missing.rows.length;
    if (!args.apply || missing.rows.length === 0) continue;
    const dims =
      table === 'items'
        ? ', image_width = earlier.image_width, image_height = earlier.image_height, image_mime = earlier.image_mime'
        : '';
    const upd = await client.query(
      `update ${table} later
          set image_url = earlier.image_url${dims}
         from ${table} earlier
        where later.game_version_id = $1
          and earlier.game_version_id = $2
          and earlier.uuid = later.uuid
          and later.image_url is null
          and earlier.image_url is not null`,
      [to, from],
    );
    console.log(`[polyfill] ${table}: ${upd.rowCount} updated`);
  }
  if (args.apply) {
    await client.query('commit');
    console.log(`[polyfill] applied: ${total} images carried from ${from} into ${to}`);
  } else {
    await client.query('rollback');
    console.log(`[polyfill] dry run: ${total} images would be carried from ${from} into ${to} (--apply to write)`);
  }
} catch (e) {
  await client.query('rollback').catch(() => {});
  throw e;
} finally {
  client.release();
  await pool.end();
}
