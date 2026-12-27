/**
 * Blueprints left out of Crafting altogether (073, the owner's call of
 * 2026-12-27): records the game files call blueprints that are not
 * crafting in the player's sense. They are not listed, hidden or not,
 * whichever source describes them, and one already in the Catalog is
 * taken out. The product stays an ordinary item where the Catalog has
 * it.
 *
 * Kept by hand. Matched by uuid (the game's own record id, the same at
 * every source); the key is there for the reader.
 */
export interface FilteredBlueprint {
  uuid: string;
  key: string;
  why: string;
}

const MISSION_ITEM = 'mission item: made for one errand, no quality effect';

export const CRAFTING_FILTER: readonly FilteredBlueprint[] = [
  // Wikelo's Metamaterial Tests
  { uuid: 'c9c67e69-063a-4d28-a156-d5809776ee22', key: 'BP_CRAFT_Carryable_2H_CY_CollectorMaterial_001', why: MISSION_ITEM },
  { uuid: 'd31e71e2-38f1-4773-8c4f-2507ca0470db', key: 'BP_CRAFT_Carryable_2H_SQ_CollectorMaterial_002', why: MISSION_ITEM },
  { uuid: '8bdcdcfb-105f-40f6-9807-4609be3e31b9', key: 'BP_CRAFT_Carryable_2H_CY_CollectorMaterial_003', why: MISSION_ITEM },
  { uuid: '5469e507-bc4b-4faa-8b57-84d85d516cff', key: 'BP_CRAFT_Carryable_2H_CY_CollectorMaterial_004', why: MISSION_ITEM },
  { uuid: '10e4ff2e-28b7-4601-bf94-e8c169372be3', key: 'BP_CRAFT_Carryable_2H_CY_CollectorMaterial_005', why: MISSION_ITEM },
  { uuid: 'b4b94507-305b-4884-81dd-e3813b24c5e7', key: 'BP_CRAFT_Carryable_2H_CY_CollectorMaterial_006', why: MISSION_ITEM },
  { uuid: '663e35a2-ff59-4ec2-89f9-9f7365700287', key: 'BP_CRAFT_Carryable_2H_CY_CollectorMaterial_007', why: MISSION_ITEM },
  { uuid: '09dc3330-4347-4c82-9ad2-bc13f7ebb5f7', key: 'BP_CRAFT_Carryable_2H_CY_CollectorMaterial_008', why: MISSION_ITEM },
  // the Probe and the TH-01 Propulsor
  { uuid: 'ea3c2e6f-5dbb-4a98-b2c2-491cde65201d', key: 'BP_CRAFT_Carryable_2H_FL_MissionItem_Microsatellite_a', why: MISSION_ITEM },
  { uuid: '00eabb01-d628-49f5-a1f6-7c9df4ad9259', key: 'BP_CRAFT_Carryable_2H_FL_MissionItem_prototype_ship_component_2_a', why: MISSION_ITEM },
];

export const FILTERED_UUIDS: ReadonlySet<string> = new Set(CRAFTING_FILTER.map((f) => f.uuid));
