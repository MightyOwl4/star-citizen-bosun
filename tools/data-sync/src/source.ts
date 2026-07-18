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
    type: z.string().nullable().optional().default(null),
    sub_type: z.string().nullable().optional().default(null),
    rarity: z.string().nullable().optional().default(null),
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

// Commodity list records are complete (no detail fetch needed): the
// catalog is the source of truth for materials, incl. raw↔refined links.
export const commoditySchema = z.object({
  uuid: z.uuid(),
  name: z.string(),
  display_name: z.string().nullable().optional().default(null),
  kind: z.string().nullable().optional().default(null),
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
  // Detail payloads only: the ore-distribution tree. We consume just
  // the per-material quality quantization here; the rest (signatures,
  // probabilities, deposit compositions) is a future feature's food.
  locations: z
    .array(
      z.object({
        resources: z
          .array(
            z.object({
              materials: z
                .array(
                  z.object({
                    uuid: z.string().nullable().optional().default(null),
                    quality_quantized_values: z
                      .array(z.number())
                      .nullish()
                      .transform((v) => v ?? []),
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
  images: z.array(imageSchema).optional().default([]),
});
export type SourceLocation = z.infer<typeof locationSchema>;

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
