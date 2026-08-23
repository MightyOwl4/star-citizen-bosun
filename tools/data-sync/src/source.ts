/**
 * Zod models of the SC Wiki API payloads we consume. Strict on the
 * fields we rely on (drift fails loudly), silent on additions.
 * Shapes captured from live probes 2026-07-18 — see fixtures/.
 */
import { z } from 'zod';

export const ingredientSchema = z.object({
  name: z.string(),
  kind: z.enum(['resource', 'item']),
  resource_type_uuid: z.uuid().nullable(),
  item_uuid: z.uuid().nullable(),
  quantity_scu: z.number().nullable(),
  quantity: z.number().nullable(),
});
export type SourceIngredient = z.infer<typeof ingredientSchema>;

// Dismantle entries are sparser: resource-shaped in all observed data,
// but we tolerate item-shaped ones symmetrically.
export const dismantleSchema = z.object({
  name: z.string(),
  resource_type_uuid: z.uuid().nullable().optional().default(null),
  item_uuid: z.uuid().nullable().optional().default(null),
  quantity_scu: z.number().nullable().optional().default(null),
  quantity: z.number().nullable().optional().default(null),
});
export type SourceDismantle = z.infer<typeof dismantleSchema>;

export const blueprintSchema = z.object({
  uuid: z.uuid(),
  key: z.string().nullable().optional().default(null),
  output_item_uuid: z.uuid(),
  output_name: z.string().nullable(),
  craft_time_seconds: z.number().int().nonnegative(),
  is_available_by_default: z.boolean(),
  game_version: z.string(),
  unlocking_missions_count: z.number().int().nonnegative(),
  ingredients: z.array(ingredientSchema),
  dismantle_returns: z.array(dismantleSchema).optional().default([]),
  output: z.object({
    uuid: z.uuid(),
    name: z.string().nullable(), // observed null on rare records

    class: z.string().nullable().optional().default(null),
    type: z.string().nullable().optional().default(null),
    sub_type: z.string().nullable().optional().default(null),
    grade: z.string().nullable().optional().default(null),
  }),
});
export type SourceBlueprint = z.infer<typeof blueprintSchema>;

export const blueprintPageSchema = z.object({
  data: z.array(blueprintSchema),
  meta: z.object({
    current_page: z.number().int(),
    last_page: z.number().int(),
    total: z.number().int(),
  }),
});
export type BlueprintPage = z.infer<typeof blueprintPageSchema>;

const imageSchema = z.object({
  original_url: z.string().nullable().optional().default(null),
  thumbnail_url: z.string().nullable().optional().default(null),
});

export const itemDetailSchema = z.object({
  data: z.object({
    uuid: z.uuid(),
    name: z.string(),
    class_name: z.string().nullable().optional().default(null),
    // identity fields (004): `class` here is the component classifier
    // ("Military", "Competition", …); `grade` the in-game letter grade
    class: z.string().nullable().optional().default(null),
    grade: z.union([z.string(), z.number()]).nullable().optional().default(null),
    size: z.number().nullable().optional().default(null),
    type_label: z.string().nullable().optional().default(null),
    sub_type_label: z.string().nullable().optional().default(null),
    type: z.string().nullable().optional().default(null),
    sub_type: z.string().nullable().optional().default(null),
    rarity: z.string().nullable().optional().default(null),
    // module slots on the item itself (027b): a mining laser's
    // consumable ports take MiningModifier modules
    ports: z
      .array(
        z.object({
          name: z.string(),
          type: z.string().nullable().optional().default(null),
          sub_type: z.string().nullable().optional().default(null),
          sizes: z
            .object({
              min: z.number().nullable().optional().default(null),
              max: z.number().nullable().optional().default(null),
            })
            .nullable()
            .optional()
            .default(null),
          editable: z
            .boolean()
            .nullish()
            .transform((v) => v ?? false),
        }),
      )
      .nullable()
      .optional()
      .transform((v) => v ?? []),
    // weapon identity (FPS: type "Sniper Rifle" / class "Ballistic";
    // ship guns: type "Ballistic Cannon" — their `class` is junk "Gun")
    personal_weapon: z
      .object({
        type: z.string().nullable().optional().default(null),
        class: z.string().nullable().optional().default(null),
      })
      .nullable()
      .optional()
      .default(null),
    vehicle_weapon: z
      .object({
        type: z.string().nullable().optional().default(null),
      })
      .nullable()
      .optional()
      .default(null),
    // Gem items (hand-minables) are resource containers whose default
    // composition lists constituent commodities with weights — the
    // dominant one is the item↔commodity link.
    resource_container: z
      .object({
        default_composition: z
          .array(
            z.object({
              weight: z.number().nullable().optional().default(null),
              commodity: z
                .object({ uuid: z.string() })
                .nullable()
                .optional()
                .default(null),
            }),
          )
          .nullish()
          .transform((v) => v ?? []),
      })
      .nullable()
      .optional()
      .default(null),
    images: z.array(imageSchema).optional().default([]),
  }),
});
export type ItemDetail = z.infer<typeof itemDetailSchema>['data'];

/** `/items?filter[type]=…` pages: entries carry the detail shape (027) */
export const itemPageSchema = z.object({
  data: z.array(itemDetailSchema.shape.data),
  meta: z.object({
    current_page: z.number().int(),
    last_page: z.number().int(),
    total: z.number().int(),
  }),
});

// Commodity list records are complete (no detail fetch needed): the
// catalog is the source of truth for materials, incl. raw↔refined links.
export const commoditySchema = z.object({
  uuid: z.uuid(),
  name: z.string(),
  display_name: z.string().nullable().optional().default(null),
  kind: z.string().nullable().optional().default(null),
  // Mining/scan scalars (feature 003) — null on most commodities.
  density_g_per_cc: z.number().nullable().optional().default(null),
  instability: z.number().nullable().optional().default(null),
  resistance: z.number().nullable().optional().default(null),
  volatility: z.number().nullable().optional().default(null),
  volatility_health_decay_per_second: z.number().nullable().optional().default(null),
  signature: z.number().nullable().optional().default(null),
  is_mineable: z.boolean().optional().default(false),
  has_ship_mineables: z.boolean().optional().default(false),
  has_fps_mineables: z.boolean().optional().default(false),
  has_ground_vehicle_mineables: z.boolean().optional().default(false),
  has_harvestables: z.boolean().optional().default(false),
  tier: z.union([z.string(), z.number()]).nullable().optional().default(null),
  refined_version: z
    .object({ uuid: z.string().nullable().optional().default(null) })
    .nullable()
    .optional()
    .default(null),
  // Only present on detail payloads: the raw (ore) variants of a
  // refined commodity, e.g. Agricium → [Agricium (Ore)].
  raw_versions: z
    .array(z.object({ uuid: z.string(), name: z.string() }))
    .optional()
    .default([]),
  // Detail payloads only: the ore-distribution tree — spawn odds and
  // quality per location, plus rock archetypes (deposits) with cluster
  // shape and per-material composition (feature 003).
  locations: z
    .array(
      z.object({
        uuid: z.string().nullable().optional().default(null),
        group_probability: z.number().nullable().optional().default(null),
        relative_probability: z.number().nullable().optional().default(null),
        quality_min: z.number().nullable().optional().default(null),
        quality_max: z.number().nullable().optional().default(null),
        resources: z
          .array(
            z.object({
              key: z.string().nullable().optional().default(null),
              label: z.string().nullable().optional().default(null),
              signature: z.number().nullable().optional().default(null),
              clustering: z
                .object({
                  min_size: z.number().nullable().optional().default(null),
                  max_size: z.number().nullable().optional().default(null),
                  min_proximity: z.number().nullable().optional().default(null),
                  max_proximity: z.number().nullable().optional().default(null),
                  probability: z.number().nullable().optional().default(null),
                })
                .nullable()
                .optional()
                .default(null),
              materials: z
                .array(
                  z.object({
                    uuid: z.string().nullable().optional().default(null),
                    quality_quantized_values: z
                      .array(z.number())
                      .nullish()
                      .transform((v) => v ?? []),
                    quality_min: z.number().nullable().optional().default(null),
                    quality_max: z.number().nullable().optional().default(null),
                    quality_mean: z.number().nullable().optional().default(null),
                    quality_stddev: z.number().nullable().optional().default(null),
                    min_percentage: z.number().nullable().optional().default(null),
                    max_percentage: z.number().nullable().optional().default(null),
                    instability: z.number().nullable().optional().default(null),
                    resistance: z.number().nullable().optional().default(null),
                  }),
                )
                .optional()
                .default([]),
            }),
          )
          .optional()
          .default([]),
      }),
    )
    .optional()
    .default([]),
  images: z.array(imageSchema).optional().default([]),
});
export type SourceCommodity = z.infer<typeof commoditySchema>;

export const commodityDetailResponseSchema = z.object({ data: commoditySchema });

export const commodityPageSchema = z.object({
  data: z.array(commoditySchema),
  meta: z.object({
    current_page: z.number().int(),
    last_page: z.number().int(),
    total: z.number().int(),
  }),
});

export const locationSchema = z.object({
  uuid: z.uuid(),
  name: z.string(),
  slug: z.string().nullable().optional().default(null),
  designation: z.string().nullable().optional().default(null),
  system: z.string().nullable().optional().default(null),
  has_resources: z.boolean().optional().default(false),
  version: z.string().nullable().optional().default(null),
  type: z
    .object({
      name: z.string().nullable().optional().default(null),
      classification: z.string().nullable().optional().default(null),
    })
    .nullable()
    .optional()
    .default(null),
  parent: z
    .object({
      uuid: z.string().nullable().optional().default(null),
      name: z.string().nullable().optional().default(null),
    })
    .nullable()
    .optional()
    .default(null),
  // The in-game QT feature list (hangars, pads, shops, …). Always []
  // on list payloads — only detail fetches populate it.
  amenities: z.array(z.object({ name: z.string() })).optional().default([]),
  images: z.array(imageSchema).optional().default([]),
});
export type SourceLocation = z.infer<typeof locationSchema>;

export const locationDetailResponseSchema = z.object({ data: locationSchema });

export const locationPageSchema = z.object({
  data: z.array(locationSchema),
  meta: z.object({
    current_page: z.number().int(),
    last_page: z.number().int(),
    total: z.number().int(),
  }),
});

export function pickImage(images: z.infer<typeof imageSchema>[]): string | null {
  const first = images[0];
  return first?.thumbnail_url ?? first?.original_url ?? null;
}

// ---- vehicles (013) -------------------------------------------------
// The list payload is complete (identity + insurance + stats + ports);
// there is no detail endpoint stage. Deep stat blocks are accepted as
// unknown and flattened generically in normalize.

const enLabelSchema = z
  .object({ en_EN: z.string().nullable().optional().default(null) })
  .nullable()
  .optional()
  .default(null);

/** ports nest (027b): a gun turret holds a gimbal holds the gun; a
 * mining cab holds the laser. Children are optional and recursive. */
export interface SourceVehiclePort {
  name: string;
  editable: boolean;
  type: string | null;
  sub_type: string | null;
  sizes: { min: number | null; max: number | null } | null;
  equipped_item_uuid: string | null;
  equipped_item: { name: string | null } | null;
  ports: SourceVehiclePort[];
}

export const vehiclePortSchema: z.ZodType<SourceVehiclePort, unknown> = z.object({
  name: z.string(),
  editable: z
    .boolean()
    .nullish()
    .transform((v) => v ?? false),
  type: z.string().nullable().optional().default(null),
  sub_type: z.string().nullable().optional().default(null),
  sizes: z
    .object({
      min: z.number().nullable().optional().default(null),
      max: z.number().nullable().optional().default(null),
    })
    .nullable()
    .optional()
    .default(null),
  // CIG guids don't always respect RFC version nibbles — z.uuid() is
  // too strict here; postgres's uuid type takes any 8-4-4-4-12 hex
  equipped_item_uuid: z.guid().nullable().optional().default(null),
  equipped_item: z
    .object({ name: z.string().nullable().optional().default(null) })
    .nullable()
    .optional()
    .default(null),
  ports: z
    .lazy(() => z.array(vehiclePortSchema))
    .nullable()
    .optional()
    .transform((v) => v ?? []),
});

export const vehicleSchema = z.object({
  // same nibble laxity as ports — some vehicle guids are non-RFC
  uuid: z.guid(),
  name: z.string(),
  slug: z.string().nullable().optional().default(null),
  class_name: z.string().nullable().optional().default(null),
  version: z.string().nullable().optional().default(null),
  manufacturer: z
    .object({
      name: z.string().nullable().optional().default(null),
      code: z.string().nullable().optional().default(null),
    })
    .nullable()
    .optional()
    .default(null),
  role: z.string().nullable().optional().default(null),
  career: z.string().nullable().optional().default(null),
  size: enLabelSchema,
  size_class: z.number().nullable().optional().default(null),
  production_status: enLabelSchema,
  is_spaceship: z
    .boolean()
    .nullish()
    .transform((v) => v ?? true),
  cargo_capacity: z.number().nullable().optional().default(null),
  // microSCU in the source (1_010_000 ≈ 1.01 SCU)
  vehicle_inventory: z.number().nullable().optional().default(null),
  crew: z
    .object({
      min: z.number().nullable().optional().default(null),
      max: z.number().nullable().optional().default(null),
    })
    .nullable()
    .optional()
    .default(null),
  health: z.number().nullable().optional().default(null),
  shield_hp: z.number().nullable().optional().default(null),
  mass_total: z.number().nullable().optional().default(null),
  insurance: z
    .object({
      claim_time: z.number().nullable().optional().default(null),
      expedite_time: z.number().nullable().optional().default(null),
      expedite_cost: z.number().nullable().optional().default(null),
    })
    .nullable()
    .optional()
    .default(null),
  msrp: z.number().nullable().optional().default(null),
  images: z.array(imageSchema).optional().default([]),
  ports: z.array(vehiclePortSchema).optional().default([]),
  // deep stat blocks, flattened generically (arrays are skipped there)
  sizes: z.unknown().optional(),
  emission: z.unknown().optional(),
  speed: z.unknown().optional(),
  agility: z.unknown().optional(),
  afterburner: z.unknown().optional(),
  shield: z.unknown().optional(),
  fuel: z.unknown().optional(),
  quantum: z.unknown().optional(),
  weaponry: z.unknown().optional(),
  seating: z.unknown().optional(),
});
export type SourceVehicle = z.infer<typeof vehicleSchema>;

export const vehicleDetailResponseSchema = z.object({ data: vehicleSchema });

export const vehiclePageSchema = z.object({
  data: z.array(vehicleSchema),
  meta: z.object({
    current_page: z.number().int(),
    last_page: z.number().int(),
    total: z.number().int(),
  }),
});
