/**
 * Locker (035): the character's SLOTS — six fixed body slots, the
 * manageable mounts of whatever armor is worn on them (stowed-weapon
 * slots, knife, gadgets), and the rails of whatever gun sits on a
 * mount (optics / barrel / underbarrel). Consumable-class slots are
 * deliberately not managed (magazines, grenades, medpen loops, helmet
 * internals). Pure; the page wires it to hooks. Reuses the fleet
 * loadout's Slot/SlotView shapes so SlotRow renders both.
 */
import type { ComponentKind } from '@/components/ComponentIcon/ComponentIcon';
import type { Slot, SlotView } from '@/lib/loadout';
import type { ItemPortRow, ItemRow } from '@/types/crafting';

/** one locker_slots row — worn or kit, the shape is the same */
export interface LockerSlotRow {
  kit_id: string;
  slot_key: string;
  item_uuid: string;
  holding_id: number | null;
  quality: number | null;
  /** the line came from a stash unit (046): true with holding_id null
   * = the unit left ("away"); false = a loose pick, nothing tracked */
  from_stash: boolean;
  updated_at: string;
}

export type BodySlotKey = 'helmet' | 'undersuit' | 'torso' | 'arms' | 'legs' | 'backpack';

const BODY_KEYS = new Set<string>(['helmet', 'undersuit', 'torso', 'arms', 'legs', 'backpack']);

export function isBodyKey(key: string): key is BodySlotKey {
  return BODY_KEYS.has(key);
}

/** the game hangs a point on the outermost piece offering it */
export const PROVIDER_ORDER: readonly BodySlotKey[] = [
  'backpack', 'torso', 'arms', 'legs', 'undersuit', 'helmet',
];
export const providerRank = (p: BodySlotKey): number => PROVIDER_ORDER.indexOf(p);

/** one manageable point a worn body piece offers */
export interface BodyPoint {
  /** the character-level point name — the port's name */
  point: string;
  /** the worn key the point renders under: '<root>/<ordinal>' */
  key: string;
  provider: BodySlotKey;
  port: ItemPortRow;
  rule: GearPortRule;
}

/**
 * Every manageable point the given body pieces offer (046 shares it
 * with the kit planner). `body` maps a root key to the item worn
 * there.
 */
export function bodyPoints(
  body: ReadonlyMap<string, ItemRow>,
  itemPortsByItem: ReadonlyMap<string, readonly ItemPortRow[]>,
): BodyPoint[] {
  const out: BodyPoint[] = [];
  for (const def of BODY_SLOTS) {
    const piece = body.get(def.key);
    if (!piece) continue;
    for (const ip of itemPortsByItem.get(piece.uuid) ?? []) {
      if (!ip.editable) continue;
      const rule = gearPortRule(ip);
      if (!rule) continue;
      out.push({ point: ip.name, key: `${def.key}/${ip.ordinal}`, provider: def.key, port: ip, rule });
    }
  }
  return out;
}

/**
 * The keys the worn view SHOWS: the character has one of each point,
 * so an occupied point silences its empty twins and an all-empty
 * group keeps only the outermost piece's slot.
 */
export function shownPointKeys(
  points: readonly BodyPoint[],
  occupied: ReadonlySet<string>,
): Set<string> {
  const byPoint = new Map<string, BodyPoint[]>();
  for (const p of points) byPoint.set(p.point, [...(byPoint.get(p.point) ?? []), p]);
  const shown = new Set<string>();
  for (const group of byPoint.values()) {
    const taken = group.filter((c) => occupied.has(c.key));
    if (taken.length > 0) {
      for (const c of taken) shown.add(c.key);
    } else {
      shown.add([...group].sort((a, b) => providerRank(a.provider) - providerRank(b.provider))[0]!.key);
    }
  }
  return shown;
}

export interface BodySlotDef {
  key: BodySlotKey;
  label: string;
  itemType: string;
}

/** display order: top-down the way the character dresses */
export const BODY_SLOTS: readonly BodySlotDef[] = [
  { key: 'helmet', label: 'Helmet', itemType: 'Char_Armor_Helmet' },
  { key: 'undersuit', label: 'Undersuit', itemType: 'Char_Armor_Undersuit' },
  { key: 'torso', label: 'Torso', itemType: 'Char_Armor_Torso' },
  { key: 'arms', label: 'Arms', itemType: 'Char_Armor_Arms' },
  { key: 'legs', label: 'Legs', itemType: 'Char_Armor_Legs' },
  { key: 'backpack', label: 'Backpack', itemType: 'Char_Armor_Backpack' },
];

export interface GearPortRule {
  itemType: string;
  subTypes?: readonly (string | null)[];
  kind: ComponentKind;
  /** display name (the raw port names are bone ids) */
  label: string;
}

/**
 * The manageable-mount whitelist (prod-pinned 2026-09-06). Everything
 * else — magazines, grenades, consumable loops, helmet internals,
 * armor-piece ports on hardsuit undersuits (v2) — returns null and is
 * simply not a slot.
 */
export function gearPortRule(
  ip: Pick<ItemPortRow, 'port_type' | 'sub_type'>,
): GearPortRule | null {
  switch (ip.port_type) {
    case 'WeaponPersonal':
      switch (ip.sub_type) {
        case 'Grenade':
          return null;
        case 'Knife':
          // field-verified (2026-09-07): the "knife" slot is the second
          // utility slot — it holds a rangefinder or another multitool
          // as readily as the blade
          return { itemType: 'WeaponPersonal', subTypes: ['Knife', 'Gadget'], kind: 'module', label: 'utility' };
        case 'Gadget':
          // the utility loop (legs/undersuit): handheld TOOLS — the
          // multitool, the medgun — which are WeaponPersonal/Gadget
          // items, not the mining gadgets of the Gadget loops
          return { itemType: 'WeaponPersonal', subTypes: ['Gadget'], kind: 'module', label: 'utility' };
        default:
          // Small (holster) / Medium / Large stowed-weapon slots; the
          // size range gates, the subTypes keep knives out — but the
          // handheld tools ride weapon slots too (a MaxLift stows on
          // the back, a medgun holsters as the sidearm)
          return {
            itemType: 'WeaponPersonal',
            subTypes: ['Small', 'Medium', 'Large', 'Gadget'],
            kind: 'gun',
            label: ip.sub_type === 'Small' ? 'sidearm' : 'stowed weapon',
          };
      }
    case 'Gadget':
      return { itemType: 'Gadget', kind: 'module', label: 'gadget' };
    case 'WeaponAttachment':
      switch (ip.sub_type) {
        case 'IronSight':
          return { itemType: 'WeaponAttachment', subTypes: ['IronSight'], kind: 'module', label: 'optics' };
        case 'Barrel':
          return { itemType: 'WeaponAttachment', subTypes: ['Barrel'], kind: 'module', label: 'barrel' };
        case 'BottomAttachment':
          // underbarrel rails take utility attachments too (flashlights)
          return { itemType: 'WeaponAttachment', subTypes: ['BottomAttachment', 'Utility'], kind: 'module', label: 'underbarrel' };
        case 'Utility':
          // the multitool's head slot (module_attach): without an
          // OreBit / LifeGuard / SRT / tractor head the tool is inert
          return { itemType: 'WeaponAttachment', subTypes: ['Utility'], kind: 'module', label: 'attachment' };
        default:
          return null; // magazines and canisters
      }
    default:
      return null;
  }
}

/** the equipped torso's backpack port gates the backpack body slot —
 * Light/Medium/Heavy cores take packs up to size 1/2/3 */
export function backpackGate(
  torsoPorts: readonly ItemPortRow[] | undefined,
): { sizeMin: number | null; sizeMax: number | null } {
  const p = torsoPorts?.find((ip) => ip.port_type === 'Char_Armor_Backpack');
  return { sizeMin: p?.size_min ?? null, sizeMax: p?.size_max ?? null };
}

/**
 * One kit's slots (worn, for the page) as SlotViews: the six body
 * roots always render; a worn piece opens its manageable mounts; a
 * stowed gun opens its rails. Keys: 'torso', 'torso/14', 'torso/2/1'.
 */
export function lockerView(
  rows: readonly LockerSlotRow[],
  itemsByUuid: Map<string, ItemRow>,
  itemPortsByItem: Map<string, ItemPortRow[]> = new Map(),
): SlotView[] {
  const byKey = new Map(rows.map((r) => [r.slot_key, r]));
  const equippedFor = (key: string): SlotView['equipped'] => {
    const row = byKey.get(key);
    if (!row) return null; // gear has no stock: no row = empty
    const item = itemsByUuid.get(row.item_uuid) ?? null;
    return {
      item,
      name: item?.name ?? '(unknown item)',
      source: row.holding_id !== null ? 'stash' : 'loose',
      holdingId: row.holding_id,
      quality: row.quality,
    };
  };

  const torso = byKey.get('torso');
  const torsoItem = torso ? itemsByUuid.get(torso.item_uuid) : undefined;
  const gate = backpackGate(torsoItem ? itemPortsByItem.get(torsoItem.uuid) : undefined);

  // Port names are CHARACTER-level attachment points, not per-piece
  // slots: backpack, torso and undersuit all offer wep_stocked_2/3 and
  // gadget_attach_1; legs and undersuit both offer wep_sidearm and the
  // utility loops. The character has ONE of each point, so a point
  // occupied anywhere silences its empty twins, and an all-empty group
  // keeps only the outermost piece's slot — where the game hangs it.
  const body = new Map<string, ItemRow>();
  for (const def of BODY_SLOTS) {
    const row = byKey.get(def.key);
    const piece = row ? itemsByUuid.get(row.item_uuid) : undefined;
    if (piece) body.set(def.key, piece);
  }
  const shownMounts = shownPointKeys(bodyPoints(body, itemPortsByItem), new Set(byKey.keys()));

  const views: SlotView[] = [];
  for (const def of BODY_SLOTS) {
    const slot: Slot = {
      key: def.key,
      name: def.label,
      itemType: def.itemType,
      sizeMin: def.key === 'backpack' ? gate.sizeMin : null,
      sizeMax: def.key === 'backpack' ? gate.sizeMax : null,
      kind: 'armor',
      group: 'other',
      depth: 0,
      container: false,
      locked: false,
      stock: null,
      stockName: null,
    };
    const equipped = equippedFor(slot.key);
    views.push({ slot, equipped });

    const piece = equipped?.item ?? null;
    for (const ip of piece ? (itemPortsByItem.get(piece.uuid) ?? []) : []) {
      if (!ip.editable) continue;
      const rule = gearPortRule(ip);
      if (!rule) continue;
      // this piece offers the point, but another worn piece provides it
      if (!shownMounts.has(`${def.key}/${ip.ordinal}`)) continue;
      const child: Slot = {
        key: `${def.key}/${ip.ordinal}`,
        name: rule.label,
        itemType: rule.itemType,
        sizeMin: ip.size_min,
        sizeMax: ip.size_max,
        kind: rule.kind,
        group: 'other',
        depth: 1,
        container: false,
        locked: false,
        stock: null,
        stockName: null,
        subTypes: rule.subTypes,
      };
      const childEquipped = equippedFor(child.key);
      views.push({ slot: child, equipped: childEquipped });

      // a stowed gun opens its rails one level down
      const gun = childEquipped?.item ?? null;
      if (!gun || rule.itemType !== 'WeaponPersonal') continue;
      for (const rail of itemPortsByItem.get(gun.uuid) ?? []) {
        if (!rail.editable) continue;
        const railRule = gearPortRule(rail);
        if (!railRule || railRule.itemType !== 'WeaponAttachment') continue;
        const railSlot: Slot = {
          key: `${def.key}/${ip.ordinal}/${rail.ordinal}`,
          name: railRule.label,
          itemType: railRule.itemType,
          sizeMin: rail.size_min,
          sizeMax: rail.size_max,
          kind: railRule.kind,
          group: 'other',
          depth: 2,
          container: false,
          locked: false,
          stock: null,
          stockName: null,
          subTypes: railRule.subTypes,
        };
        views.push({ slot: railSlot, equipped: equippedFor(railSlot.key) });
      }
    }
  }
  return views;
}

export interface LabelledView {
  view: SlotView;
  /** the loadout name — "Weapon 1", "Sidearm", "Utility 2", "Gadget" */
  label: string;
}

/**
 * The page's grouping of worn views (user, 2026-09-07): the armor
 * worn, then every weapon point in one place (mains first, numbered),
 * then the utility loops leading the gadget loop — the game's own
 * panel order. Shared by the page and the stow checklist (046).
 */
export function wornGroups(views: readonly SlotView[]): {
  armor: SlotView[];
  weapons: LabelledView[];
  utility: LabelledView[];
} {
  let mains = 0;
  const weapons = views
    .filter((v) => v.slot.depth === 1 && v.slot.kind === 'gun')
    .sort((a, b) => Number(a.slot.name !== 'stowed weapon') - Number(b.slot.name !== 'stowed weapon'))
    .map((view) => ({
      view,
      label: view.slot.name === 'stowed weapon' ? `Weapon ${++mains}` : 'Sidearm',
    }));
  let utils = 0;
  const utility = views
    .filter((v) => v.slot.depth === 1 && (v.slot.itemType === 'Gadget' || v.slot.name === 'utility'))
    .sort((a, b) => Number(a.slot.itemType === 'Gadget') - Number(b.slot.itemType === 'Gadget'))
    .map((view) => ({
      view,
      label: view.slot.itemType === 'Gadget' ? 'Gadget' : `Utility ${++utils}`,
    }));
  return { armor: views.filter((v) => v.slot.depth === 0), weapons, utility };
}

/** the rails under a gun's (or tool's) key */
export function railsOf(views: readonly SlotView[], key: string): SlotView[] {
  return views.filter((v) => v.slot.depth === 2 && v.slot.key.startsWith(`${key}/`));
}

/** every item uuid whose ports the view needs: worn pieces AND the
 * guns stowed on them (rails are two levels deep) */
export function portHolderUuids(rows: readonly LockerSlotRow[]): string[] {
  return [...new Set(rows.map((r) => r.item_uuid))];
}
