/**
 * SC Wiki API client. Read-only, paginated, politely throttled.
 * Mixed-build guard: a pull whose records span two game versions aborts
 * (the wiki is mid-update) rather than producing a chimera snapshot.
 */
import {
  blueprintPageSchema,
  commodityDetailResponseSchema,
  commodityPageSchema,
  itemDetailSchema,
  itemPageSchema,
  locationDetailResponseSchema,
  locationPageSchema,
  vehicleDetailResponseSchema,
  vehiclePageSchema,
  type ItemDetail,
  type SourceBlueprint,
  type SourceCommodity,
  type SourceLocation,
  type SourceVehicle,
} from './source.ts';

const BASE = 'https://api.star-citizen.wiki/api';
const THROTTLE_MS = 150;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const RETRIES = 3;

async function getJson(url: string): Promise<unknown | null> {
  // the wiki sits behind Cloudflare — transient 5xx (525 SSL handshake,
  // 502/503) and network blips killed whole scheduled runs; retry with
  // backoff before declaring failure
  for (let attempt = 0; ; attempt++) {
    let status: number | string;
    try {
      const res = await fetch(url, { headers: { accept: 'application/json' } });
      if (res.status === 404) return null;
      if (res.ok) return res.json();
      if (res.status < 500 || attempt >= RETRIES) {
        throw new Error(`GET ${url} -> ${res.status}`);
      }
      status = res.status;
    } catch (e) {
      if (attempt >= RETRIES || (e instanceof Error && e.message.startsWith('GET '))) {
        throw e;
      }
      status = 'network error';
    }
    await sleep(1000 * 2 ** attempt);
    console.warn(`[fetch] ${status} on ${url} — retry ${attempt + 1}/${RETRIES}`);
  }
}

/**
 * One page of a LIST. A list always exists, so "not found" or an empty
 * body is the source being mid-deploy, not an answer (2026-12-30: the
 * scheduled sync died in the schema check on `null` for
 * /blueprints?page=N, and the next request an hour later was fine).
 * Retried like a 5xx, then failed in words.
 */
async function getPage(url: string): Promise<unknown> {
  for (let attempt = 0; ; attempt++) {
    const raw = await getJson(url);
    if (raw !== null && raw !== undefined) return raw;
    if (attempt >= RETRIES) {
      throw new Error(`source answered nothing for ${url} (not found or an empty body) — retry later`);
    }
    await sleep(1000 * 2 ** attempt);
    console.warn(`[fetch] nothing on ${url} — retry ${attempt + 1}/${RETRIES}`);
  }
}

export class MixedBuildError extends Error {
  constructor(a: string, b: string) {
    super(`source switched game version mid-pull: ${a} vs ${b} — retry later`);
  }
}

export async function fetchAllBlueprints(
  base = BASE,
): Promise<{ build: string; records: SourceBlueprint[] }> {
  const records: SourceBlueprint[] = [];
  let build: string | null = null;
  let page = 1;
  let lastPage = 1;
  do {
    const raw = await getPage(`${base}/blueprints?page=${page}`);
    const parsed = blueprintPageSchema.parse(raw);
    lastPage = parsed.meta.last_page;
    for (const rec of parsed.data) {
      build ??= rec.game_version;
      if (rec.game_version !== build) throw new MixedBuildError(build, rec.game_version);
      records.push(rec);
    }
    page += 1;
    if (page <= lastPage) await sleep(THROTTLE_MS);
  } while (page <= lastPage);
  if (!build) throw new Error('source returned zero blueprints');
  return { build, records };
}

/**
 * Pull all locations. `expectedBuild` (from the blueprint pull) enforces
 * the mixed-build guard across endpoints — records that carry a version
 * must match it.
 */
export async function fetchAllLocations(
  expectedBuild: string,
  base = BASE,
): Promise<SourceLocation[]> {
  const records: SourceLocation[] = [];
  let page = 1;
  let lastPage = 1;
  do {
    const raw = await getPage(`${base}/locations?page=${page}`);
    const parsed = locationPageSchema.parse(raw);
    lastPage = parsed.meta.last_page;
    for (const rec of parsed.data) {
      if (rec.version !== null && rec.version !== expectedBuild) {
        throw new MixedBuildError(expectedBuild, rec.version);
      }
      records.push(rec);
    }
    page += 1;
    if (page <= lastPage) await sleep(THROTTLE_MS);
  } while (page <= lastPage);
  return records;
}

/**
 * Pull the full vehicle catalog (~295, 013). The list payload is
 * complete — no detail stage. Vehicles stamp the same channel-qualified
 * build as the other endpoints, so the mixed-build guard applies.
 */
export async function fetchAllVehicles(
  expectedBuild: string,
  base = BASE,
): Promise<SourceVehicle[]> {
  const records: SourceVehicle[] = [];
  let page = 1;
  let lastPage = 1;
  do {
    const raw = await getPage(`${base}/vehicles?page=${page}&limit=100`);
    const parsed = vehiclePageSchema.parse(raw);
    lastPage = parsed.meta.last_page;
    for (const rec of parsed.data) {
      if (rec.version !== null && rec.version !== expectedBuild) {
        throw new MixedBuildError(expectedBuild, rec.version);
      }
      records.push(rec);
    }
    page += 1;
    if (page <= lastPage) await sleep(THROTTLE_MS);
  } while (page <= lastPage);
  return records;
}

/**
 * Pull every catalog item of the given types (027 — the ship-component
 * "game library": shields, coolers, …), one filtered listing per type.
 * The list payload carries the detail shape, so no enrich stage.
 */
export async function fetchCatalogItems(
  types: readonly string[],
  base = BASE,
): Promise<ItemDetail[]> {
  const records: ItemDetail[] = [];
  for (const type of types) {
    let page = 1;
    let lastPage = 1;
    do {
      const raw = await getPage(
        `${base}/items?filter%5Btype%5D=${encodeURIComponent(type)}&limit=100&page=${page}`,
      );
      const parsed = itemPageSchema.parse(raw);
      lastPage = parsed.meta.last_page;
      records.push(...parsed.data);
      page += 1;
      if (page <= lastPage) await sleep(THROTTLE_MS);
    } while (page <= lastPage);
    await sleep(THROTTLE_MS);
  }
  return records;
}

/** Pull the full commodity catalog (~7 pages). No version stamps here. */
export async function fetchAllCommodities(base = BASE): Promise<SourceCommodity[]> {
  const records: SourceCommodity[] = [];
  let page = 1;
  let lastPage = 1;
  do {
    const raw = await getPage(`${base}/commodities?page=${page}`);
    const parsed = commodityPageSchema.parse(raw);
    lastPage = parsed.meta.last_page;
    records.push(...parsed.data);
    page += 1;
    if (page <= lastPage) await sleep(THROTTLE_MS);
  } while (page <= lastPage);
  return records;
}

export async function fetchCommodityDetail(
  uuid: string,
  base = BASE,
): Promise<SourceCommodity | null> {
  const raw = await getJson(`${base}/commodities/${uuid}`);
  if (raw === null) return null;
  return commodityDetailResponseSchema.parse(raw).data;
}

/** The list shows a hull's top-level hardpoints only; the full port
 * TREE (the gun under its gimbal, the laser in the cab — 027b) is on
 * the detail endpoint. Keyed by uuid like the other detail pulls. */
export async function fetchVehicleDetail(
  uuid: string,
  base = BASE,
): Promise<SourceVehicle | null> {
  const raw = await getJson(`${base}/vehicles/${uuid}`);
  if (raw === null) return null;
  return vehicleDetailResponseSchema.parse(raw).data;
}

export async function fetchLocationDetail(
  uuid: string,
  base = BASE,
): Promise<SourceLocation | null> {
  const raw = await getJson(`${base}/locations/${uuid}`);
  if (raw === null) return null;
  return locationDetailResponseSchema.parse(raw).data;
}

export async function fetchItemDetail(uuid: string, base = BASE): Promise<ItemDetail | null> {
  const raw = await getJson(`${base}/items/${uuid}`);
  if (raw === null) return null;
  return itemDetailSchema.parse(raw).data;
}

/** Fetch details for many uuids, throttled; nulls (404s) are dropped.
 * Enrichment is BEST-EFFORT: a uuid that still fails after retries is
 * skipped with a warning — the 6-hourly schedule self-heals it — but a
 * failure STREAK aborts (the source is down, not unlucky). */
export async function fetchDetails<T>(
  uuids: Iterable<string>,
  one: (uuid: string) => Promise<T | null>,
): Promise<Map<string, T>> {
  const out = new Map<string, T>();
  let streak = 0;
  for (const uuid of uuids) {
    try {
      const detail = await one(uuid);
      if (detail !== null) out.set(uuid, detail);
      streak = 0;
    } catch (e) {
      streak += 1;
      console.warn(`[fetch] detail skipped (${uuid}): ${(e as Error).message}`);
      if (streak >= 5) throw new Error(`detail fetches failing in a streak: ${(e as Error).message}`);
    }
    await sleep(THROTTLE_MS);
  }
  return out;
}
