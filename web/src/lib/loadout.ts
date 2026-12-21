/**
 * Loadout (feature 027/027b): the SLOTS a ship exposes — its editable
 * leaf ports (the gun under the gimbal, the laser in the cab, the
 * shield, …) plus the module slots of whatever is equipped on a port
 * (a mining laser's consumable ports) — what fits each, what is on it
 * now, and what may go there from Stash vs the game library. Pure;
 * the page wires it to hooks.
 */
import type { ComponentKind } from '@/components/ComponentIcon/ComponentIcon';
import type { FleetLoadoutRow } from '@/lib/api/fleet';
import type { ItemPortRow, ItemRow, VehiclePortRow } from '@/types/crafting';
import type { HoldingRow } from '@/types/materials';

/** leaf port types the loadout can change; mounts (Turret, ToolArm…) are containers */
const PORT_ITEM_TYPE: Record<string, string> = {
  Shield: 'Shield',
  Cooler: 'Cooler',
  PowerPlant: 'PowerPlant',
  QuantumDrive: 'QuantumDrive',
  Radar: 'Radar',
  JumpDrive: 'JumpDrive',
  QuantumInterdictionGenerator: 'QuantumInterdictionGenerator',
  WeaponGun: 'WeaponGun',
  WeaponMining: 'WeaponMining',
};

/** the explicit display order (user, 2026-08-23): rows on the cards,
 * the same sequence flat on the ship page */
const TYPE_ORDER: readonly string[] = [
  'PowerPlant', 'Cooler',
  'QuantumDrive', 'Radar', 'JumpDrive',
  'Shield',
  'QuantumInterdictionGenerator', 'WeaponGun',
  'WeaponMining', 'MiningModifier',
  'Container',
];
export function typeRank(itemType: string): number {
  const i = TYPE_ORDER.indexOf(itemType);
  return i < 0 ? TYPE_ORDER.length : i;
}

/** ore pods (067): a miner's pod saddles are `Container`/`Cargo`
 * ports like many fixed cargo fittings — the pod ones are the
 * editable ones that carry an ore pod from the factory */
const POD_ITEM_TYPE = 'Container';
const POD_CLASS = 'cargo_shipmining_pod_';
export function isOrePodPort(port: VehiclePortRow): boolean {
  return (
    port.port_type === 'Container' &&
    port.sub_type === 'Cargo' &&
    port.editable &&
    /\bore pod\b/i.test(port.equipped_item_name ?? '')
  );
}
/** the hull family a stock pod is made for ("mole", "prospector",
 * "golem"), read off its class; null when it does not say */
export function podFamily(stock: Pick<ItemRow, 'class'> | null): string | null {
  const cls = stock?.class?.toLowerCase() ?? '';
  if (!cls.startsWith(POD_CLASS)) return null;
  return cls.slice(POD_CLASS.length).split('_')[0] || null;
}
/** a pod fits the hulls its class names — the enhanced MISC pod's
 * `…_moleprospector_…` goes on both the MOLE and the Prospector */
export function podFits(item: Pick<ItemRow, 'class'>, family: string): boolean {
  const cls = item.class?.toLowerCase() ?? '';
  return cls.startsWith(POD_CLASS) && cls.slice(POD_CLASS.length).split('_')[0].includes(family);
}

const MODULE_ITEM_TYPE: Record<string, string> = {
  MiningModifier: 'MiningModifier',
};

export type PortGroup = 'core' | 'nav' | 'defence' | 'offence' | 'utility' | 'other';
export const PORT_GROUP_ORDER: readonly PortGroup[] = ['core', 'nav', 'defence', 'offence', 'utility', 'other'];

export function groupForType(itemType: string): PortGroup {
  switch (itemType) {
    case 'PowerPlant':
    case 'Cooler':
      return 'core';
    case 'QuantumDrive':
    case 'Radar':
    case 'JumpDrive':
      return 'nav';
    case 'Shield':
      return 'defence';
    case 'QuantumInterdictionGenerator':
    case 'WeaponGun':
      return 'offence';
    case 'WeaponMining':
    case 'MiningModifier':
    case 'Container':
      return 'utility';
    default:
      return 'other';
  }
}

export function kindForType(itemType: string): ComponentKind {
  switch (itemType) {
    case 'Shield': return 'shield';
    case 'Cooler': return 'cooler';
    case 'PowerPlant': return 'power';
    case 'QuantumDrive': return 'quantum';
    case 'Radar': return 'radar';
    case 'JumpDrive': return 'jump';
    case 'QuantumInterdictionGenerator': return 'generic';
    case 'WeaponGun': return 'gun';
    case 'WeaponMining': return 'laser';
    case 'MiningModifier': return 'module';
    case 'Container': return 'pod';
    default: return 'generic';
  }
}

/** a port of a loadout type — shown; changeable only when editable.
 * Capital hulls lock their core components (Polaris: Glacis, Serac,
 * Stellate) — still worth listing, as read-only, so the kit is
 * visible. But a locked port only earns a row when the hull offers NO
 * editable port of that type: with an editable sibling present the
 * locked ones are bones, not components (the MOLE carries one real
 * radar and three per-cab `hardpoint_radar_cab_*` dummies). */
export function isLoadoutPort(
  port: VehiclePortRow,
  /** port types with at least one editable port on this hull */
  editableTypes: ReadonlySet<string> = new Set(),
): boolean {
  if (isOrePodPort(port)) return true;
  if (port.port_type === null || !(port.port_type in PORT_ITEM_TYPE)) return false;
  if (!port.editable) {
    // weapons/lasers only when editable (a fixed gun port is just a child of its mount)
    if (groupForType(PORT_ITEM_TYPE[port.port_type]) === 'offence' || port.port_type === 'WeaponMining') return false;
    return !editableTypes.has(port.port_type);
  }
  return true;
}

/** one changeable place on the ship */
export interface Slot {
  /** "<port ordinal>" or "<port ordinal>/<item port ordinal>" */
  key: string;
  /** the hardpoint / item port name */
  name: string;
  itemType: string;
  sizeMin: number | null;
  sizeMax: number | null;
  kind: ComponentKind;
  group: PortGroup;
  /** nesting for display: under a listed mount, inside an item (modules), both */
  depth: number;
  /** a mount listed for orientation (a turret carrying several guns) — not equippable */
  container: boolean;
  /** the game does not allow changing this port (capital core components) */
  locked: boolean;
  /** the stock item (ship ports only), when the catalog knows it */
  stock: ItemRow | null;
  stockName: string | null;
  /** when set, the item's sub_type must match too (gear slots, 035:
   * an IronSight rail must not offer barrels) — ship slots never set it */
  subTypes?: readonly (string | null)[];
  /** ore pod saddles only (067): the hull family the pod must be made for */
  podFamily?: string;
}

export type EquipSource = 'stash' | 'loose' | 'stock';

export interface SlotView {
  slot: Slot;
  equipped: {
    item: ItemRow | null;
    name: string;
    source: EquipSource;
    holdingId: number | null;
    quality: number | null;
  } | null;
}

/** type match (and sub_type, when the slot narrows it) and size inside
 * the slot's range (unknown sizes pass) */
export function slotAccepts(
  slot: Pick<Slot, 'itemType' | 'sizeMin' | 'sizeMax' | 'subTypes' | 'podFamily'>,
  item: ItemRow,
): boolean {
  if (item.type !== slot.itemType) return false;
  if (slot.subTypes && !slot.subTypes.includes(item.sub_type)) return false;
  if (slot.podFamily && !podFits(item, slot.podFamily)) return false;
  if (item.size === null) return true;
  if (slot.sizeMin !== null && item.size < slot.sizeMin) return false;
  if (slot.sizeMax !== null && item.size > slot.sizeMax) return false;
  return true;
}

/**
 * The ship's slots with what sits on them: editable leaf ports in
 * group, then ordinal order; under a port whose equipped item has
 * module ports, one module slot each.
 */
export function loadoutView(
  ports: readonly VehiclePortRow[],
  loadout: readonly FleetLoadoutRow[],
  itemsByUuid: Map<string, ItemRow>,
  itemPortsByItem: Map<string, ItemPortRow[]> = new Map(),
): SlotView[] {
  const byKey = new Map(loadout.map((l) => [l.slot_key, l]));
  const equippedFor = (
    key: string,
    stock: ItemRow | null,
    stockName: string | null,
  ): SlotView['equipped'] => {
    const row = byKey.get(key);
    // a row without an item is the port left EMPTY on purpose (030) —
    // not the stock part, which only a missing row means
    if (row && row.item_uuid === null) return null;
    if (row) {
      const item = itemsByUuid.get(row.item_uuid!) ?? null;
      return {
        item,
        name: item?.name ?? '(unknown item)',
        source: row.holding_id !== null ? 'stash' : 'loose',
        holdingId: row.holding_id,
        quality: row.quality,
      };
    }
    if (stock || stockName) {
      return { item: stock, name: stock?.name ?? stockName ?? '', source: 'stock', holdingId: null, quality: null };
    }
    return null;
  };

  const byOrdinal = new Map(ports.map((p) => [p.ordinal, p]));
  // a mount worth listing: the nearest ancestor carrying 2+ editable
  // leaves (a remote turret with two guns, a cab with several lasers).
  // Single-leaf mounts stay hidden — the gun or laser stands for them,
  // as every configurator does it; a laser then heads its own modules.
  const editableTypes = new Set(
    ports.filter((p) => p.editable && p.port_type !== null).map((p) => p.port_type!),
  );
  const leafCount = new Map<number, number>();
  for (const p of ports) {
    if (!isLoadoutPort(p, editableTypes)) continue;
    for (let a = p.parent_ordinal; a !== null; a = byOrdinal.get(a)?.parent_ordinal ?? null) {
      leafCount.set(a, (leafCount.get(a) ?? 0) + 1);
    }
  }
  const listedMount = (p: VehiclePortRow): VehiclePortRow | null => {
    for (let a = p.parent_ordinal; a !== null; a = byOrdinal.get(a)?.parent_ordinal ?? null) {
      if ((leafCount.get(a) ?? 0) >= 2) return byOrdinal.get(a) ?? null;
    }
    return null;
  };

  // a pod saddle earns a row only when the catalog knows its stock
  // pod and so which pods fit (the ROC's pod is not an item)
  const podFamilyOf = (p: VehiclePortRow): string | null =>
    isOrePodPort(p) ? podFamily(itemsByUuid.get(p.equipped_item_uuid ?? '') ?? null) : null;
  const leaves = ports
    .filter((p) => isLoadoutPort(p, editableTypes) && (!isOrePodPort(p) || podFamilyOf(p) !== null))
    .map((port) => {
      const itemType = isOrePodPort(port) ? POD_ITEM_TYPE : PORT_ITEM_TYPE[port.port_type!];
      return { port, itemType, group: groupForType(itemType), mount: listedMount(port) };
    })
    .sort(
      (a, b) =>
        PORT_GROUP_ORDER.indexOf(a.group) - PORT_GROUP_ORDER.indexOf(b.group) ||
        typeRank(a.itemType) - typeRank(b.itemType) ||
        // free-standing parts first, then the listed mounts with theirs
        Number(a.mount !== null) - Number(b.mount !== null) ||
        (a.mount?.ordinal ?? a.port.ordinal) - (b.mount?.ordinal ?? b.port.ordinal) ||
        a.port.ordinal - b.port.ordinal,
    );

  const views: SlotView[] = [];
  let lastMount: number | null = null;
  for (const { port, itemType, group, mount } of leaves) {
    if (mount && mount.ordinal !== lastMount) {
      views.push({
        slot: {
          key: `mount:${mount.ordinal}`,
          name: mount.name,
          itemType: '',
          sizeMin: mount.size_min,
          sizeMax: mount.size_max,
          kind: 'mount',
          group,
          depth: 0,
          container: true,
          locked: true,
          stock: null,
          stockName: mount.equipped_item_name,
        },
        equipped: null,
      });
    }
    lastMount = mount?.ordinal ?? null;
    const base = mount ? 1 : 0;
    const stock = port.equipped_item_uuid ? (itemsByUuid.get(port.equipped_item_uuid) ?? null) : null;
    const slot: Slot = {
      key: String(port.ordinal),
      name: port.name,
      itemType,
      sizeMin: port.size_min,
      sizeMax: port.size_max,
      kind: kindForType(itemType),
      group,
      depth: base,
      container: false,
      locked: !port.editable,
      stock,
      stockName: port.equipped_item_name,
      ...(podFamilyOf(port) ? { podFamily: podFamilyOf(port)! } : {}),
    };
    const equipped = equippedFor(slot.key, stock, port.equipped_item_name);
    views.push({ slot, equipped });
    // module slots of whatever sits on the port
    const holder = equipped?.item ?? null;
    for (const ip of holder ? (itemPortsByItem.get(holder.uuid) ?? []) : []) {
      if (!ip.editable || !ip.port_type || !(ip.port_type in MODULE_ITEM_TYPE)) continue;
      const mType = MODULE_ITEM_TYPE[ip.port_type];
      const mSlot: Slot = {
        key: `${port.ordinal}/${ip.ordinal}`,
        name: ip.name,
        itemType: mType,
        sizeMin: ip.size_min,
        sizeMax: ip.size_max,
        kind: kindForType(mType),
        group,
        depth: base + 1,
        container: false,
        locked: false,
        stock: null,
        stockName: null,
      };
      views.push({ slot: mSlot, equipped: equippedFor(mSlot.key, null, null) });
    }
  }
  return views;
}

export interface StashCandidate {
  holding: HoldingRow;
  item: ItemRow;
  /** already sitting at this place (unlinked) — equipping links without a move */
  aboard: boolean;
}

/**
 * Item holdings that fit the slot. Units already at the owning place —
 * a ship, or the worn loadout (035) — but not linked to any slot are
 * offered first: linking them moves nothing.
 */
export function stashCandidates(
  slot: Slot,
  holdings: readonly HoldingRow[],
  itemsByUuid: Map<string, ItemRow>,
  placeId: string,
  /** links per holding id across ALL ships' AND locker slots */
  linksByHolding: ReadonlyMap<number, number> = new Map(),
): StashCandidate[] {
  const out: StashCandidate[] = [];
  for (const h of holdings) {
    if (h.item_uuid === null || Number(h.quantity) <= 0) continue;
    const aboard = h.location_uuid === placeId;
    // a merged holding of quantity n backs n links — anywhere in the
    // fleet or the locker. Fully linked = nothing free: a unit equipped
    // elsewhere must not be offered (equipping would quietly strip it).
    if ((linksByHolding.get(h.id) ?? 0) >= Number(h.quantity)) continue;
    const item = itemsByUuid.get(h.item_uuid);
    if (!item || !slotAccepts(slot, item)) continue;
    out.push({ holding: h, item, aboard });
  }
  return out.sort(
    (a, b) =>
      Number(b.aboard) - Number(a.aboard) ||
      a.item.name.localeCompare(b.item.name) ||
      (b.holding.quality ?? -1) - (a.holding.quality ?? -1),
  );
}


/** catalog items that fit the slot, by name */
export function catalogCandidates(slot: Slot, items: readonly ItemRow[]): ItemRow[] {
  return items.filter((i) => slotAccepts(slot, i)).sort((a, b) => a.name.localeCompare(b.name));
}

/** how many slots each holding backs — feed it BOTH fleet and locker
 * rows so a unit equipped anywhere is never offered twice (035) */
export function linksByHolding(
  loadout: readonly { holding_id: number | null }[],
): Map<number, number> {
  const by = new Map<number, number>();
  for (const l of loadout) if (l.holding_id !== null) by.set(l.holding_id, (by.get(l.holding_id) ?? 0) + 1);
  return by;
}

/** holdings sitting aboard a ship — what blocks its removal */
export function aboardHoldings(shipId: string, holdings: readonly HoldingRow[]): HoldingRow[] {
  return holdings.filter((h) => h.location_uuid === shipId && Number(h.quantity) > 0);
}

/** module slots under a port slot — they go when the holder goes */
export function childViews(views: readonly SlotView[], key: string): SlotView[] {
  return views.filter((v) => v.slot.key.startsWith(`${key}/`));
}
