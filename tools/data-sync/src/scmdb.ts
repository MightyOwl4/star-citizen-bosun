/**
 * SCMDB crafting-data source (feature 004). scmdb.net publishes its
 * game-file extraction as public versioned dumps ("public, read-only
 * catalog" per their robots.txt) — slot names, per-slot quality→stat
 * modifier curves, dismantle rules, and per-item product stats that
 * the wiki API does not carry. One fetch per sync run, credited on the
 * Thanks page. GUIDs are CIG entity guids and match the wiki API's.
 */
import { z } from 'zod';
import type { Snapshot } from './normalize.ts';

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
  type: z.string().nullable().optional().default(null),
  subtype: z.string().nullable().optional().default(null),
  tiers: z
    .array(z.object({ slots: z.array(slotSchema).optional().default([]) }))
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

export interface ScmdbCrafting {
  blueprints: ScmdbBlueprints;
  items: ScmdbItems;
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

async function fetchFrom(base: string, channel: 'live' | 'ptu'): Promise<ScmdbCrafting | null> {
  try {
    const get = async (url: string) => {
      const res = await fetch(url, {
        headers: { accept: 'application/json', 'user-agent': USER_AGENT },
      });
      if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`);
      return res.json();
    };
    let files: { blueprints: string; items: string } | null = null;
    try {
      const manifest = z
        .object({
          schema: z.number(),
          channels: z.record(
            z.string(),
            z.object({
              version: z.string(),
              files: z.object({ crafting_blueprints: z.string(), crafting_items: z.string() }),
            }),
          ),
        })
        .parse(await get(`${base}/latest.json`));
      const ch = manifest.channels[channel];
      if (ch) files = { blueprints: ch.files.crafting_blueprints, items: ch.files.crafting_items };
    } catch (e) {
      console.warn(`[sync] scmdb manifest unavailable, trying legacy index: ${(e as Error).message}`);
    }
    if (!files) {
      const versions = z
        .array(z.object({ version: z.string() }))
        .parse(await get(`${base}/game-versions.json`));
      const v = versions[0]?.version;
      if (!v) return null;
      files = { blueprints: `crafting_blueprints-${v}.json`, items: `crafting_items-${v}.json` };
    }
    const out = {
      blueprints: scmdbBlueprintsSchema.parse(await get(`${base}/${files.blueprints}`)),
      items: scmdbItemsSchema.parse(await get(`${base}/${files.items}`)),
    };
    console.log(`[sync] scmdb dumps from ${base}`);
    return out;
  } catch (e) {
    console.warn(`[sync] scmdb source ${base} unavailable: ${(e as Error).message}`);
    return null;
  }
}

// ---- extraction ----

/** "Agricium (Metal)" / "Raw Ouratite (Nonmetal)" → "agricium" / "ouratite" */
function baseKey(name: string): string {
  return name
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/^Raw\s+/, '')
    .trim()
    .toLowerCase();
}

export interface ExtractCraftingResult {
  droppedBlueprints: number;
  droppedOptions: number;
  droppedBlacklist: number;
  droppedItemStats: number;
}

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
 * scmdb dumps → snapshot rows. Blueprint guids must exist in the
 * snapshot (else dropped + counted); slot options resolve by base name
 * against snapshot materials (preferring refined forms — crafting
 * consumes refined) and items (exact name).
 */
export function extractCrafting(
  snapshot: Snapshot,
  scmdb: ScmdbCrafting,
): ExtractCraftingResult {
  const result: ExtractCraftingResult = {
    droppedBlueprints: 0,
    droppedOptions: 0,
    droppedBlacklist: 0,
    droppedItemStats: 0,
  };

  // resolution maps
  const materialByBase = new Map<string, { uuid: string; kind: string }>();
  for (const m of snapshot.materials.values()) {
    const key = baseKey(m.name);
    const existing = materialByBase.get(key);
    if (!existing || (existing.kind !== 'refined' && m.kind === 'refined')) {
      materialByBase.set(key, { uuid: m.uuid, kind: m.kind });
    }
  }
  const itemByName = new Map<string, string>();
  for (const i of snapshot.items.values()) itemByName.set(i.name.toLowerCase(), i.uuid);
  const blueprintByUuid = new Map(snapshot.blueprints.map((b) => [b.uuid, b]));

  // properties vocabulary
  snapshot.craftingProperties = Object.entries(scmdb.blueprints.properties).map(
    ([key, p]) => ({ key, name: p.name, unit: p.unit, category: p.category }),
  );

  // dismantle meta + blacklist (guids are CIG commodity guids == ours)
  const dis = scmdb.blueprints.dismantle;
  snapshot.craftingMeta = {
    scmdb_version: scmdb.blueprints.version,
    dismantle_efficiency: dis?.efficiency ?? null,
    dismantle_time_seconds: dis?.dismantleTimeSeconds ?? null,
  };
  snapshot.dismantleBlacklist = [];
  for (const r of dis?.blacklistedResources ?? []) {
    if (snapshot.materials.has(r.guid)) snapshot.dismantleBlacklist.push(r.guid);
    else result.droppedBlacklist += 1;
  }

  // slots / options / modifiers
  snapshot.blueprintSlots = [];
  snapshot.slotOptions = [];
  snapshot.slotModifiers = [];
  for (const bp of scmdb.blueprints.blueprints) {
    const ours = blueprintByUuid.get(bp.guid);
    if (!ours) {
      result.droppedBlueprints += 1;
      continue;
    }
    ours.fab_type = bp.type;
    ours.fab_subtype = bp.subtype;
    const slots = bp.tiers[0]?.slots ?? [];
    slots.forEach((slot, slotOrdinal) => {
      snapshot.blueprintSlots.push({
        blueprint_uuid: bp.guid,
        ordinal: slotOrdinal,
        name: slot.name,
      });
      slot.options.forEach((o, optOrdinal) => {
        let material_uuid: string | null = null;
        let item_uuid: string | null = null;
        if (o.type === 'resource' && o.resourceName) {
          material_uuid = materialByBase.get(baseKey(o.resourceName))?.uuid ?? null;
        } else if (o.itemName) {
          item_uuid =
            itemByName.get(o.itemName.toLowerCase()) ??
            materialByBase.get(baseKey(o.itemName))?.uuid ??
            null;
          // organics like Yormandi Eye live in the materials catalog
          if (item_uuid && !snapshot.items.has(item_uuid)) {
            material_uuid = item_uuid;
            item_uuid = null;
          }
        }
        if (material_uuid === null && item_uuid === null) {
          result.droppedOptions += 1;
          return;
        }
        snapshot.slotOptions.push({
          blueprint_uuid: bp.guid,
          slot_ordinal: slotOrdinal,
          ordinal: optOrdinal,
          kind: o.type === 'resource' ? 'resource' : 'item',
          material_uuid,
          item_uuid,
          quantity: o.quantity,
          min_quality: o.minQuality,
        });
      });
      slot.modifiers.forEach((m, modOrdinal) => {
        if (!m.propertyKey) return;
        snapshot.slotModifiers.push({
          blueprint_uuid: bp.guid,
          slot_ordinal: slotOrdinal,
          ordinal: modOrdinal,
          property_key: m.propertyKey,
          start_quality: m.startQuality,
          end_quality: m.endQuality,
          modifier_at_start: m.modifierAtStart,
          modifier_at_end: m.modifierAtEnd,
        });
      });
    });
  }

  // per-item product stats, pools resolved and flattened
  snapshot.itemStats = [];
  for (const raw of scmdb.items.items) {
    const uuid = raw.entityClass;
    if (!snapshot.items.has(uuid)) {
      result.droppedItemStats += 1;
      continue;
    }
    const rows: Array<{ grp: string; key: string; num: number | null; text: string | null }> =
      [];
    const scalars: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(raw)) {
      if (k === 'entityClass') continue;
      const pool = POOL_FIELDS.find(([field]) => field === k);
      if (pool) {
        const idx = typeof v === 'number' ? v : -1;
        const resolved = (scmdb.items[pool[1]] as unknown[])[idx];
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
    for (const r of byKey.values()) {
      snapshot.itemStats.push({ item_uuid: uuid, ...r });
    }
  }

  return result;
}
