// Row shapes of the crafting dataset (supabase/migrations/00001).
// Hand-written until generated database types replace the stub.

export interface GameVersion {
  id: number;
  channel: 'LIVE' | 'PTU' | 'EPTU' | 'TECH-PREVIEW';
  build: string;
  status: 'syncing' | 'complete';
}

export interface MaterialRow {
  uuid: string;
  name: string;
  kind: 'raw_resource' | 'refined' | 'gem' | 'component' | 'unknown';
  unit: 'scu' | 'count';
  tier: string | null;
  image_url: string | null;
}

export interface ItemRow {
  uuid: string;
  name: string;
  class: string | null;
  type: string | null;
  sub_type: string | null;
  grade: string | null;
  rarity: string | null;
  image_url: string | null;
}

export interface BlueprintRow {
  uuid: string;
  output_item_uuid: string;
  craft_time_seconds: number;
  is_available_by_default: boolean;
  unlocking_missions_count: number;
}

export interface EdgeRow {
  blueprint_uuid: string;
  ordinal: number;
  kind: 'resource' | 'item';
  material_uuid: string | null;
  item_uuid: string | null;
  quantity: number;
  unit: 'scu' | 'count';
}
