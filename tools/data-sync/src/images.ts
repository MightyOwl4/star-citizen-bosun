/**
 * Item image metadata (crafting polish): mime + pixel dimensions,
 * sniffed from the first bytes of each image so the web can lay out
 * by true aspect ratio (the wiki mixes portrait armor shots with 16:9+
 * weapon cutouts). Best-effort: a failed measurement leaves nulls.
 *
 * Cost control: dimensions are immutable per URL, so the previous
 * complete version's measurements are reused — only new URLs cost a
 * (range-limited) request.
 */
import type pg from 'pg';
import type { Snapshot } from './normalize.ts';

const USER_AGENT = 'Bosun (github.com/MightyOwl4/star-citizen-bosun)';
const RANGE_BYTES = 65535; // JPEG SOF can sit deep; WebP/PNG need ~30
const CONCURRENCY = 8;

export interface ImageDims {
  width: number;
  height: number;
  mime: string;
}

export function parseImageDims(b: Uint8Array): ImageDims | null {
  return parseWebp(b) ?? parsePng(b) ?? parseJpeg(b);
}

const le24 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8) | (b[o + 2] << 16);
const le16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const be32 = (b: Uint8Array, o: number) =>
  ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
const be16 = (b: Uint8Array, o: number) => (b[o] << 8) | b[o + 1];
const ascii = (b: Uint8Array, o: number, n: number) =>
  String.fromCharCode(...b.subarray(o, o + n));

function parseWebp(b: Uint8Array): ImageDims | null {
  if (b.length < 30 || ascii(b, 0, 4) !== 'RIFF' || ascii(b, 8, 4) !== 'WEBP') return null;
  const fmt = ascii(b, 12, 4);
  if (fmt === 'VP8X') {
    return { width: le24(b, 24) + 1, height: le24(b, 27) + 1, mime: 'image/webp' };
  }
  if (fmt === 'VP8 ') {
    // lossy: 3-byte frame tag, then start code 9d 01 2a, then dims
    if (b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) return null;
    return { width: le16(b, 26) & 0x3fff, height: le16(b, 28) & 0x3fff, mime: 'image/webp' };
  }
  if (fmt === 'VP8L') {
    if (b[20] !== 0x2f) return null;
    const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
    return {
      width: (bits & 0x3fff) + 1,
      height: ((bits >>> 14) & 0x3fff) + 1,
      mime: 'image/webp',
    };
  }
  return null;
}

function parsePng(b: Uint8Array): ImageDims | null {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (b.length < 24 || !sig.every((v, i) => b[i] === v)) return null;
  return { width: be32(b, 16), height: be32(b, 20), mime: 'image/png' };
}

function parseJpeg(b: Uint8Array): ImageDims | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) {
      i += 1;
      continue;
    }
    const marker = b[i + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    const segLen = be16(b, i + 2);
    // SOF0–SOF15 minus DHT/JPG/DAC carry the frame dimensions
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { width: be16(b, i + 7), height: be16(b, i + 5), mime: 'image/jpeg' };
    }
    i += 2 + segLen;
  }
  return null;
}

/**
 * Where the wiki serves item art from (fixtures + live API). The sync
 * only ever measures images on these hosts — an image_url anywhere
 * else is "no image", so a poisoned catalog record can't point the
 * runner at an arbitrary endpoint.
 */
export const IMAGE_HOSTS: ReadonlySet<string> = new Set([
  'media.starcitizen.tools',
  'starcitizen.tools',
  'cstone.space',
]);

/**
 * Hard cap on bytes read per image — exactly what the Range request
 * asks for. A server that ignores Range and streams the whole file
 * (or an endless one) is cut off here instead of being buffered.
 */
export const MAX_IMAGE_BYTES = RANGE_BYTES + 1;

export function imageUrlAllowed(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && IMAGE_HOSTS.has(u.hostname);
  } catch {
    return false;
  }
}

/** Read at most `cap` bytes from a body stream, then cancel the rest. */
export async function readCapped(
  body: ReadableStream<Uint8Array> | null,
  cap: number,
): Promise<Uint8Array> {
  if (!body) return new Uint8Array(0);
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < cap) {
      const { done, value } = await reader.read();
      if (done) break;
      const take = value.subarray(0, Math.min(value.length, cap - total));
      chunks.push(take);
      total += take.length;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export async function fetchDims(
  url: string,
  fetchImpl: FetchLike = fetch,
): Promise<ImageDims | null> {
  if (!imageUrlAllowed(url)) return null;
  try {
    const res = await fetchImpl(url, {
      headers: { 'user-agent': USER_AGENT, range: `bytes=0-${RANGE_BYTES}` },
      signal: AbortSignal.timeout(15_000),
      // a redirect could land anywhere, allow-list included or not:
      // a 3xx is simply "no image" rather than something to follow
      redirect: 'manual',
    });
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      return null;
    }
    return parseImageDims(await readCapped(res.body, MAX_IMAGE_BYTES));
  } catch {
    return null;
  }
}

/** The image tables and the uuid → image_url map each one had in the
 * latest complete version of the channel. */
export const IMAGE_TABLES = ['materials', 'items', 'locations', 'vehicles'] as const;
export type ImageTable = (typeof IMAGE_TABLES)[number];
export type KnownImages = Record<ImageTable, Map<string, string>>;

export function emptyKnownImages(): KnownImages {
  return { materials: new Map(), items: new Map(), locations: new Map(), vehicles: new Map() };
}

/** uuid → image_url per table, from the latest complete version. */
export async function loadKnownImages(pool: pg.Pool, channel: string): Promise<KnownImages> {
  const out = emptyKnownImages();
  for (const table of IMAGE_TABLES) {
    const r = await pool.query(
      `select uuid, image_url from ${table}
        where game_version_id = (
                select max(id) from game_versions
                 where channel = $1 and status = 'complete')
          and image_url is not null`,
      [channel],
    );
    for (const x of r.rows) out[table].set(x.uuid as string, x.image_url as string);
  }
  return out;
}

/**
 * The wiki's per-record image data comes and goes between builds: the
 * 4.10.3 sync (2026-11-13) stored no image for 19 ships that had one
 * in 4.10.2 — the L-22 among them — because the API answered
 * `images: []` for them that day. An image belongs to the record, not
 * to the build, so a record the wiki shows imageless keeps the image
 * the previous complete version had. A record the wiki DOES picture
 * takes the wiki's (possibly new) image as before. Returns how many
 * images were carried, per table; the caller logs it loudly.
 */
export function carryForwardImages(
  snapshot: Snapshot,
  known: KnownImages,
): Record<ImageTable, number> {
  const carried: Record<ImageTable, number> = { materials: 0, items: 0, locations: 0, vehicles: 0 };
  const fill = (
    rows: Iterable<{ uuid: string; image_url: string | null }>,
    table: ImageTable,
  ): void => {
    for (const r of rows) {
      if (r.image_url) continue;
      const prev = known[table].get(r.uuid);
      if (!prev) continue;
      r.image_url = prev;
      carried[table] += 1;
    }
  };
  fill(snapshot.materials.values(), 'materials');
  fill(snapshot.items.values(), 'items');
  fill(snapshot.locations, 'locations');
  fill(snapshot.vehicles, 'vehicles');
  return carried;
}

/** url → dims from the latest complete version of the channel. */
export async function loadKnownImageDims(
  pool: pg.Pool,
  channel: string,
): Promise<Map<string, ImageDims>> {
  const r = await pool.query(
    `select distinct image_url, image_width, image_height, image_mime
       from items
      where game_version_id = (
              select max(id) from game_versions
               where channel = $1 and status = 'complete')
        and image_url is not null and image_width is not null`,
    [channel],
  );
  return new Map(
    r.rows.map((x) => [
      x.image_url as string,
      { width: x.image_width, height: x.image_height, mime: x.image_mime ?? '' },
    ]),
  );
}

/** Stamp dims onto every item with an image; fetch only unknown URLs. */
export async function measureImages(
  snapshot: Snapshot,
  known: Map<string, ImageDims>,
): Promise<{ fetched: number; reused: number; failed: number }> {
  const urls = new Set<string>();
  for (const i of snapshot.items.values()) if (i.image_url) urls.add(i.image_url);
  const missing = [...urls].filter((u) => !known.has(u));

  const dims = new Map(known);
  let failed = 0;
  const queue = [...missing];
  const workers = Array.from({ length: CONCURRENCY }, async () => {
    for (let u = queue.shift(); u !== undefined; u = queue.shift()) {
      const d = await fetchDims(u);
      if (d) dims.set(u, d);
      else failed += 1;
    }
  });
  await Promise.all(workers);

  let reused = 0;
  for (const i of snapshot.items.values()) {
    if (!i.image_url) continue;
    const d = dims.get(i.image_url);
    if (!d) continue;
    if (known.has(i.image_url)) reused += 1;
    i.image_width = d.width;
    i.image_height = d.height;
    i.image_mime = d.mime;
  }
  return { fetched: missing.length - failed, reused, failed };
}
