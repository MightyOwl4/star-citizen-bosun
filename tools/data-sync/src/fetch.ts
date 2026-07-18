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
  locationDetailResponseSchema,
  locationPageSchema,
  type ItemDetail,
  type SourceBlueprint,
  type SourceCommodity,
  type SourceLocation,
} from './source.ts';

const BASE = 'https://api.star-citizen.wiki/api';
const THROTTLE_MS = 150;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function getJson(url: string): Promise<unknown | null> {
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`);
  return res.json();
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
    const raw = await getJson(`${base}/blueprints?page=${page}`);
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
    const raw = await getJson(`${base}/locations?page=${page}`);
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

/** Pull the full commodity catalog (~7 pages). No version stamps here. */
export async function fetchAllCommodities(base = BASE): Promise<SourceCommodity[]> {
  const records: SourceCommodity[] = [];
  let page = 1;
  let lastPage = 1;
  do {
    const raw = await getJson(`${base}/commodities?page=${page}`);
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

/** Fetch details for many uuids, throttled; nulls (404s) are dropped. */
export async function fetchDetails<T>(
  uuids: Iterable<string>,
  one: (uuid: string) => Promise<T | null>,
): Promise<Map<string, T>> {
  const out = new Map<string, T>();
  for (const uuid of uuids) {
    const detail = await one(uuid);
    if (detail !== null) out.set(uuid, detail);
    await sleep(THROTTLE_MS);
  }
  return out;
}
