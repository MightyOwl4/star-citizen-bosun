/**
 * SCMDB crafting-data source (feature 004). scmdb.net publishes its
 * game-file extraction as public versioned dumps ("public, read-only
 * catalog" per their robots.txt) — slot names, per-slot quality→stat
 * modifier curves, dismantle rules, and per-item product stats that
 * the wiki API does not carry. One fetch per sync run, credited on the
 * Thanks page. GUIDs are CIG entity guids and match the wiki API's.
 */
import { z } from 'zod';
import { applyCrafting, type ApplyCraftingResult } from './crafting.ts';
import type { Snapshot } from './normalize.ts';
import type { CraftingData, CraftingItem } from './sources/craftingSource.ts';

/**
 * Where the dumps come from, in order of preference. scmdb.net sits
 * behind a Cloudflare managed challenge for datacenter ranges (GitHub
 * runners, AWS — probed 2026-08-28, any UA), so Krovax mirrors the data
 * directory to a public repo; the site stays as the fallback for a
 * residential run. SCMDB_BASE overrides both (tests, emergencies).
 */
const SOURCES = process.env.SCMDB_BASE
  ? [process.env.SCMDB_BASE]
  : [
      'https://raw.githubusercontent.com/KrovaxCode/SCMDB_DATA/main/data',
      'https://scmdb.net/data',
    ];
const USER_AGENT = 'Bosun (github.com/MightyOwl4/star-citizen-bosun)';

const modifierSchema = z.object({
  startQuality: z.number().nullable().optional().default(null),
  endQuality: z.number().nullable().optional().default(null),
  modifierAtStart: z.number().nullable().optional().default(null),
  modifierAtEnd: z.number().nullable().optional().default(null),
  propertyKey: z.string().nullable().optional().default(null),
});

const optionSchema = z.object({
  type: z.string(),
  quantity: z.number(),
  minQuality: z.number().nullable().optional().default(null),
  resourceName: z.string().nullable().optional().default(null),
  itemName: z.string().nullable().optional().default(null),
});

const slotSchema = z.object({
  name: z.string().nullable().optional().default(null),
  options: z.array(optionSchema).optional().default([]),
  modifiers: z
    .array(modifierSchema)
    .nullish()
    .transform((v) => v ?? []),
});

const blueprintSchema = z.object({
  guid: z.string(),
  /** the game's own record name, e.g. BP_CRAFT_SHLD_GODI_S01_FR66_SCItem */
  tag: z.string().nullable().optional().default(null),
  /** the product's entity guid — the item's uuid in the wiki's data */
  productEntityClass: z.string().nullable().optional().default(null),
  productName: z.string().nullable().optional().default(null),
  isDefault: z.boolean().nullable().optional().default(null),
  type: z.string().nullable().optional().default(null),
  subtype: z.string().nullable().optional().default(null),
  tiers: z
    .array(
      z.object({
        craftTimeSeconds: z.number().nullable().optional().default(null),
        slots: z.array(slotSchema).optional().default([]),
      }),
    )
    .optional()
    .default([]),
});

export const scmdbBlueprintsSchema = z.object({
  version: z.string(),
  properties: z
    .record(
      z.string(),
      z.object({
        name: z.string().nullable().optional().default(null),
        unit: z.string().nullable().optional().default(null),
        category: z.string().nullable().optional().default(null),
      }),
    )
    .optional()
    .default({}),
  dismantle: z
    .object({
      efficiency: z.number().nullable().optional().default(null),
      dismantleTimeSeconds: z.number().nullable().optional().default(null),
      blacklistedResources: z
        .array(z.object({ guid: z.string() }))
        .optional()
        .default([]),
    })
    .nullable()
    .optional()
    .default(null),
  blueprints: z.array(blueprintSchema),
});
export type ScmdbBlueprints = z.infer<typeof scmdbBlueprintsSchema>;

export const scmdbItemsSchema = z.object({
  version: z.string(),
  items: z.array(z.looseObject({ entityClass: z.string() })),
  fireModesPools: z.array(z.unknown()).optional().default([]),
  ammoPools: z.array(z.unknown()).optional().default([]),
  magazinePools: z.array(z.unknown()).optional().default([]),
  damageResistancePools: z.array(z.unknown()).optional().default([]),
  signaturesPools: z.array(z.unknown()).optional().default([]),
});
export type ScmdbItems = z.infer<typeof scmdbItemsSchema>;

/**
 * The missions file (`merged-<build>.json`), read only for what says
 * where a blueprint comes from: the reward pools, and which of them a
 * current contract points at (073).
 */
export const scmdbMergedSchema = z.object({
  version: z.string().optional(),
  blueprintPools: z
    .record(
      z.string(),
      z.object({
        name: z.string(),
        source: z.string().nullable().optional().default(null),
        blueprints: z
          .array(z.looseObject({ blueprintRecord: z.string() }))
          .optional()
          .default([]),
      }),
    )
    .optional()
    .default({}),
  contracts: z
    .array(
      z.looseObject({
        blueprintRewards: z
          .array(z.looseObject({ blueprintPool: z.string().nullable().optional() }))
          .nullish(),
      }),
    )
    .optional()
    .default([]),
});
export type ScmdbMerged = z.infer<typeof scmdbMergedSchema>;

export interface ScmdbPool {
  name: string;
  source: string | null;
  /** a current contract points at this pool */
  current: boolean;
  blueprintGuids: string[];
}

/** Pools with the one fact we need of the contracts: is the pool used. */
export function poolsOf(merged: ScmdbMerged): ScmdbPool[] {
  const used = new Set<string>();
  for (const c of merged.contracts) {
    for (const r of c.blueprintRewards ?? []) if (r.blueprintPool) used.add(r.blueprintPool);
  }
  return Object.entries(merged.blueprintPools).map(([id, p]) => ({
    name: p.name,
    source: p.source,
    current: used.has(id),
    blueprintGuids: p.blueprints.map((b) => b.blueprintRecord),
  }));
}

export interface ScmdbCrafting {
  blueprints: ScmdbBlueprints;
  items: ScmdbItems;
  /** null when the missions file could not be read: crafting is still
   * usable, but nothing can be said about where blueprints come from */
  pools?: ScmdbPool[] | null;
}

/**
 * Fetch the current-version dumps. Discovery goes through the documented
 * manifest (`latest.json`, schema 2, per-channel file map — see
 * scmdb.net/docs/sync-sink-schema.md §7); the pre-manifest
 * `game-versions.json` stays as a fallback. Returns null on any failure —
 * the wiki sync must never fail because scmdb is unreachable.
 */
export async function fetchScmdbCrafting(
  channel: 'live' | 'ptu' = 'live',
  sources: readonly string[] = SOURCES,
): Promise<ScmdbCrafting | null> {
  for (const base of sources) {
    const got = await fetchFrom(base, channel);
    if (got) return got;
  }
  return null;
}

/**
 * Which build SCMDB's files describe right now, from the manifest alone
 * (a few hundred bytes) — so a scheduled run can tell there is nothing
 * new without pulling the files. Null when no source says.
 */
export async function fetchScmdbVersion(
  channel: 'live' | 'ptu' = 'live',
  sources: readonly string[] = SOURCES,
): Promise<string | null> {
  for (const base of sources) {
    try {
      const res = await fetch(`${base}/latest.json`, {
        headers: { accept: 'application/json', 'user-agent': USER_AGENT },
      });
      if (!res.ok) throw new Error(`-> ${res.status}`);
      const manifest = z
        .object({ channels: z.record(z.string(), z.object({ version: z.string() })) })
        .parse(await res.json());
      const v = manifest.channels[channel]?.version;
      if (v) return v;
    } catch (e) {
      console.warn(`[sync] scmdb manifest at ${base} unavailable: ${(e as Error).message}`);
    }
  }
  return null;
}

async function fetchFrom(base: string, channel: 'live' | 'ptu'): Promise<ScmdbCrafting | null> {
  try {
    const get = async (url: string) => {
      const res = await fetch(url, {
        headers: { accept: 'application/json', 'user-agent': USER_AGENT },
      });
      if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`);
      return res.json();
    };
    let files: { blueprints: string; items: string; merged?: string } | null = null;
    try {
      const manifest = z
        .object({
          schema: z.number(),
          channels: z.record(
            z.string(),
            z.object({
              version: z.string(),
              files: z.object({
                crafting_blueprints: z.string(),
                crafting_items: z.string(),
                merged: z.string().optional(),
              }),
            }),
          ),
        })
        .parse(await get(`${base}/latest.json`));
      const ch = manifest.channels[channel];
      if (ch) {
        files = {
          blueprints: ch.files.crafting_blueprints,
          items: ch.files.crafting_items,
          merged: ch.files.merged,
        };
      }
    } catch (e) {
      console.warn(`[sync] scmdb manifest unavailable, trying legacy index: ${(e as Error).message}`);
    }
    if (!files) {
      const versions = z
        .array(z.object({ version: z.string() }))
        .parse(await get(`${base}/game-versions.json`));
      const v = versions[0]?.version;
      if (!v) return null;
      files = {
        blueprints: `crafting_blueprints-${v}.json`,
        items: `crafting_items-${v}.json`,
        merged: `merged-${v}.json`,
      };
    }
    const out: ScmdbCrafting = {
      blueprints: scmdbBlueprintsSchema.parse(await get(`${base}/${files.blueprints}`)),
      items: scmdbItemsSchema.parse(await get(`${base}/${files.items}`)),
      pools: null,
    };
    // The missions file is a second, much larger file. Without it the
    // recipes are still good, so its failure does not fail the source.
    if (files.merged) {
      try {
        const merged = scmdbMergedSchema.parse(await get(`${base}/${files.merged}`));
        if (merged.version && merged.version !== out.blueprints.version) {
          throw new Error(`missions file is ${merged.version}, crafting ${out.blueprints.version}`);
        }
        out.pools = poolsOf(merged);
      } catch (e) {
        console.warn(`[sync] scmdb reward pools unavailable: ${(e as Error).message}`);
      }
    }
    console.log(`[sync] scmdb dumps from ${base}`);
    return out;
  } catch (e) {
    console.warn(`[sync] scmdb source ${base} unavailable: ${(e as Error).message}`);
    return null;
  }
}

// ---- extraction ----

/**
 * Flatten a stats value tree into (key, num|text) rows. Arrays index
 * into the key path; nulls and empty branches are skipped.
 */
function flatten(
  value: unknown,
  prefix: string,
  out: Array<{ key: string; num: number | null; text: string | null }>,
  depth = 0,
): void {
  if (value === null || value === undefined || depth > 7) return;
  if (typeof value === 'number') {
    if (Number.isFinite(value)) out.push({ key: prefix, num: value, text: null });
  } else if (typeof value === 'string') {
    if (value !== '') out.push({ key: prefix, num: null, text: value });
  } else if (typeof value === 'boolean') {
    out.push({ key: prefix, num: null, text: String(value) });
  } else if (Array.isArray(value)) {
    value.forEach((v, i) => flatten(v, prefix ? `${prefix}.${i}` : String(i), out, depth + 1));
  } else if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      flatten(v, prefix ? `${prefix}.${k}` : k, out, depth + 1);
    }
  }
}

// item fields that resolve through a top-level pool array
const POOL_FIELDS: Array<[string, keyof ScmdbItems, string]> = [
  ['fireModesIndex', 'fireModesPools', 'fire_modes'],
  ['ammoIndex', 'ammoPools', 'ammo'],
  ['magazineIndex', 'magazinePools', 'magazine'],
  ['damageResistanceIndex', 'damageResistancePools', 'damage_resistance'],
  ['signaturesIndex', 'signaturesPools', 'signatures'],
];

/**
 * SCMDB's files as source-neutral crafting data (073): every blueprint
 * with its slots and curves, the products it can describe (pools
 * resolved and flattened into stat rows), and the reward pools.
 */
export function toCraftingData(scmdb: ScmdbCrafting): CraftingData {
  const dis = scmdb.blueprints.dismantle;
  return {
    source: 'scmdb',
    build: scmdb.blueprints.version,
    hasSlots: true,
    properties: Object.entries(scmdb.blueprints.properties).map(([key, p]) => ({
      key,
      name: p.name,
      unit: p.unit,
      category: p.category,
    })),
    // guids are CIG commodity guids == ours
    dismantle: {
      efficiency: dis?.efficiency ?? null,
      timeSeconds: dis?.dismantleTimeSeconds ?? null,
      blacklist: (dis?.blacklistedResources ?? []).map((r) => r.guid),
    },
    blueprints: scmdb.blueprints.blueprints.map((bp) => ({
      uuid: bp.guid,
      key: bp.tag,
      productItemUuid: bp.productEntityClass,
      productName: bp.productName,
      craftTimeSeconds: bp.tiers[0]?.craftTimeSeconds ?? null,
      type: bp.type,
      subtype: bp.subtype,
      isAvailableByDefault: bp.isDefault,
      unlockingMissionsCount: null,
      slots: (bp.tiers[0]?.slots ?? []).map((slot) => ({
        name: slot.name,
        options: slot.options.map((o) => ({
          kind: o.type === 'resource' ? ('resource' as const) : ('item' as const),
          name: o.type === 'resource' ? o.resourceName : o.itemName,
          quantity: o.quantity,
          minQuality: o.minQuality,
        })),
        modifiers: slot.modifiers,
      })),
      ingredients: null,
      dismantleReturns: null,
    })),
    items: scmdb.items.items.map((raw) => itemOf(raw, scmdb.items)),
    pools: scmdb.pools
      ? scmdb.pools.map((p) => ({
          name: p.name,
          source: p.source,
          current: p.current,
          blueprintUuids: p.blueprintGuids,
        }))
      : null,
  };
}

const text = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

function itemOf(raw: ScmdbItems['items'][number], all: ScmdbItems): CraftingItem {
  const rows: CraftingItem['stats'] = [];
  const scalars: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k === 'entityClass') continue;
    const pool = POOL_FIELDS.find(([field]) => field === k);
    if (pool) {
      const idx = typeof v === 'number' ? v : -1;
      const resolved = (all[pool[1]] as unknown[])[idx];
      const flat: Array<{ key: string; num: number | null; text: string | null }> = [];
      flatten(resolved, '', flat);
      for (const f of flat) rows.push({ grp: pool[2], ...f });
    } else {
      scalars[k] = v;
    }
  }
  const flat: Array<{ key: string; num: number | null; text: string | null }> = [];
  flatten(scalars, '', flat);
  for (const f of flat) rows.push({ grp: 'base', ...f });
  // last-wins dedupe on (grp, key) — the table PK must never conflict
  const byKey = new Map(rows.map((r) => [`${r.grp}|${r.key}`, r]));
  return {
    uuid: raw.entityClass,
    name: text(raw.name),
    type: text(raw.attachType),
    subType: text(raw.attachSubType),
    size: typeof raw.size === 'number' ? raw.size : null,
    stats: [...byKey.values()],
  };
}

/** SCMDB's files written into a snapshot — see `applyCrafting`. */
export function extractCrafting(snapshot: Snapshot, scmdb: ScmdbCrafting): ApplyCraftingResult {
  return applyCrafting(snapshot, toCraftingData(scmdb));
}
