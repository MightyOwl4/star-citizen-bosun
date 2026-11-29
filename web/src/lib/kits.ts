/**
 * Kits, second pass (046): a kit is a LIST OF GEAR, not a box of
 * units. A kit with a location keys gear by the character's
 * attachment POINT ('wep_stocked_2', 'wep_sidearm', 'gadget_attach_1',
 * 'utility_attach_1'…), a rail by '<point>/<rail ordinal>'; body roots
 * stay 'torso' etc. The worn loadout keeps 035's 'root/ordinal[/rail]'
 * grammar — it renders under the providing piece. Points are
 * character-level (every torso, backpack and undersuit offers
 * wep_stocked_2/3), which is what lets a kit without a torso place
 * its guns on whatever is worn.
 *
 * Pure: the browser plans a stow (which worn rows go, under which
 * point) and an equip (strip / rehome / dress steps plus what did not
 * go by plan); stow_worn / equip_kit execute the plan atomically.
 */
import {
  BODY_SLOTS,
  bodyPoints,
  isBodyKey,
  providerRank,
  type BodyPoint,
  type LockerSlotRow,
} from '@/lib/locker';
import type { ItemPortRow, ItemRow } from '@/types/crafting';
import type { HoldingRow } from '@/types/materials';

/** the body pieces among worn rows, by root key */
export function bodyOf(
  rows: readonly LockerSlotRow[],
  itemsByUuid: ReadonlyMap<string, ItemRow>,
): Map<string, ItemRow> {
  const body = new Map<string, ItemRow>();
  for (const r of rows) {
    if (!isBodyKey(r.slot_key)) continue;
    const item = itemsByUuid.get(r.item_uuid);
    if (item) body.set(r.slot_key, item);
  }
  return body;
}

/**
 * The point a WORN key hangs on: 'torso/2' → 'wep_stocked_2' (the
 * torso's port 2); a rail 'torso/2/1' → 'wep_stocked_2/1'. Null when
 * the key is a root or its port is unknown (ports not loaded, piece
 * gone).
 */
export function pointOf(
  wornKey: string,
  body: ReadonlyMap<string, ItemRow>,
  itemPortsByItem: ReadonlyMap<string, readonly ItemPortRow[]>,
): string | null {
  const [root, ord, rail] = wornKey.split('/');
  if (!root || ord === undefined) return null;
  const piece = body.get(root);
  if (!piece) return null;
  const port = (itemPortsByItem.get(piece.uuid) ?? []).find((p) => String(p.ordinal) === ord);
  if (!port) return null;
  return rail === undefined ? port.name : `${port.name}/${rail}`;
}

/** the kit key a worn row stows under: roots as they are, gear by point */
export function kitKeyOf(
  wornKey: string,
  body: ReadonlyMap<string, ItemRow>,
  itemPortsByItem: ReadonlyMap<string, readonly ItemPortRow[]>,
): string | null {
  return isBodyKey(wornKey) ? wornKey : pointOf(wornKey, body, itemPortsByItem);
}

/** the loadout name of a point (the page's "Weapon" / "Sidearm" …) */
export function pointLabel(point: string): string {
  const base = point.split('/')[0]!;
  if (base === 'wep_sidearm') return 'Sidearm';
  if (base.startsWith('wep_')) return 'Weapon';
  if (base.startsWith('gadget_')) return 'Gadget';
  if (base.startsWith('utility_')) return 'Utility';
  return base;
}

export interface StowRow {
  worn_key: string;
  kit_key: string;
}

/**
 * The rows a partial stow sends: every picked worn root or mount,
 * plus the rails riding on a picked gun. A picked root does NOT drag
 * its mounts' gear — gear is point-based and simply re-homes. Keys
 * whose point cannot be named (ports not loaded) come back unmapped.
 */
export function stowRows(
  wornRows: readonly LockerSlotRow[],
  picked: ReadonlySet<string>,
  itemsByUuid: ReadonlyMap<string, ItemRow>,
  itemPortsByItem: ReadonlyMap<string, readonly ItemPortRow[]>,
): { rows: StowRow[]; unmapped: string[] } {
  const body = bodyOf(wornRows, itemsByUuid);
  const rows: StowRow[] = [];
  const unmapped: string[] = [];
  for (const r of wornRows) {
    const depth = r.slot_key.split('/').length - 1;
    const parent = depth === 2 ? r.slot_key.slice(0, r.slot_key.lastIndexOf('/')) : null;
    const goes = depth <= 1 ? picked.has(r.slot_key) : picked.has(parent!);
    if (!goes) continue;
    const kitKey = kitKeyOf(r.slot_key, body, itemPortsByItem);
    if (kitKey === null) unmapped.push(r.slot_key);
    else rows.push({ worn_key: r.slot_key, kit_key: kitKey });
  }
  return { rows, unmapped };
}

export type EquipStep =
  | { op: 'strip'; key: string }
  | { op: 'rehome'; moves: { from: string; to: string }[] }
  | { op: 'dress'; worn_key: string; kit_key: string; holding_id: number | null };

export interface KitMiss {
  kit_key: string;
  item_uuid: string;
  quality: number | null;
  reason: 'not here' | 'no point';
}

export interface EquipPlan {
  steps: EquipStep[];
  /** kit lines that did not go by plan — the warning after an equip */
  missing: KitMiss[];
  /** worn gear the swapped armor could not hand over — goes loose */
  shed: { worn_key: string; item_uuid: string; quality: number | null }[];
  /** kit keys already worn as listed — nothing to do */
  kept: string[];
}

export interface EquipPlanInput {
  kitRows: readonly LockerSlotRow[];
  kitLocation: string;
  wornRows: readonly LockerSlotRow[];
  holdings: readonly HoldingRow[];
  /** links per holding id across fleet ports and the WORN rows — the
   * claims; stowed kits' links are preferences and do not count */
  claimed: ReadonlyMap<number, number>;
  itemsByUuid: ReadonlyMap<string, ItemRow>;
  itemPortsByItem: ReadonlyMap<string, readonly ItemPortRow[]>;
}

const sameGear = (a: LockerSlotRow, b: LockerSlotRow) =>
  a.item_uuid === b.item_uuid && (a.quality ?? null) === (b.quality ?? null);

/**
 * Plan an equip: the worn body is the canvas, the kit paints on the
 * points it names. Worn gear elsewhere stays; a kit line already worn
 * on its point is kept; displaced pieces go loose to the kit's
 * location; armor the kit swaps hands its gear to the incoming
 * piece's same-named points (re-home); what cannot be placed or found
 * is reported, never faked.
 */
export function equipPlan(input: EquipPlanInput): EquipPlan {
  const { kitRows, kitLocation, wornRows, holdings, claimed, itemsByUuid, itemPortsByItem } = input;
  const missing: KitMiss[] = [];
  const shed: EquipPlan['shed'] = [];
  const kept: string[] = [];
  const taken = new Map<number, number>(); // units this plan draws, per holding

  /** a free unit of the kit line at the kit's location — its own
   * link first; null when none (a loose line resolves to null too) */
  const resolve = (row: LockerSlotRow): { ok: boolean; holding: number | null } => {
    if (!row.from_stash) return { ok: true, holding: null };
    const free = (h: HoldingRow) =>
      h.location_uuid === kitLocation &&
      h.item_uuid === row.item_uuid &&
      (h.quality ?? null) === (row.quality ?? null) &&
      Number(h.quantity) - (claimed.get(h.id) ?? 0) - (taken.get(h.id) ?? 0) > 0;
    const own = row.holding_id !== null ? holdings.find((h) => h.id === row.holding_id) : undefined;
    const pick = own && free(own) ? own : holdings.find(free);
    if (!pick) return { ok: false, holding: null };
    taken.set(pick.id, (taken.get(pick.id) ?? 0) + 1);
    return { ok: true, holding: pick.id };
  };

  const wornByKey = new Map(wornRows.map((r) => [r.slot_key, r]));
  const kitRoots = kitRows.filter((r) => isBodyKey(r.slot_key));
  const kitGear = kitRows.filter((r) => !isBodyKey(r.slot_key) && !r.slot_key.includes('/'));
  const kitRails = kitRows.filter((r) => !isBodyKey(r.slot_key) && r.slot_key.includes('/'));

  // 1. roots: the resulting body
  const oldBody = bodyOf(wornRows, itemsByUuid);
  const newBody = new Map(oldBody);
  const replacedRoots = new Set<string>();
  const rootDress: EquipStep[] = [];
  for (const kr of kitRoots) {
    const worn = wornByKey.get(kr.slot_key);
    if (worn && sameGear(worn, kr)) {
      kept.push(kr.slot_key);
      continue;
    }
    const unit = resolve(kr);
    if (!unit.ok) {
      missing.push({ kit_key: kr.slot_key, item_uuid: kr.item_uuid, quality: kr.quality, reason: 'not here' });
      continue;
    }
    const item = itemsByUuid.get(kr.item_uuid);
    if (item) newBody.set(kr.slot_key, item);
    else newBody.delete(kr.slot_key);
    if (worn) replacedRoots.add(kr.slot_key);
    rootDress.push({ op: 'dress', worn_key: kr.slot_key, kit_key: kr.slot_key, holding_id: unit.holding });
  }

  // 2. the points of the new body, and who sits where
  const points = bodyPoints(newBody, itemPortsByItem);
  const byPoint = new Map<string, BodyPoint[]>();
  for (const p of points) byPoint.set(p.point, [...(byPoint.get(p.point) ?? []), p]);
  for (const group of byPoint.values()) group.sort((a, b) => providerRank(a.provider) - providerRank(b.provider));

  // worn gear (depth 1) with its rails, by key
  const wornGear = wornRows.filter((r) => r.slot_key.split('/').length === 2);
  const occupant = new Map<string, LockerSlotRow>(); // worn key → gear sitting there after re-homing
  const gearStrips: EquipStep[] = [];
  const moves: { from: string; to: string }[] = [];

  // surviving gear keeps its key; orphaned gear (its root swapped)
  // re-homes to the same-named point on the new body, else goes loose
  for (const g of wornGear) {
    const root = g.slot_key.split('/')[0]!;
    if (!replacedRoots.has(root)) {
      occupant.set(g.slot_key, g);
      continue;
    }
    const point = pointOf(g.slot_key, oldBody, itemPortsByItem);
    const target = point ? (byPoint.get(point) ?? []).find((c) => !occupant.has(c.key)) : undefined;
    if (target) {
      occupant.set(target.key, g);
      moves.push({ from: g.slot_key, to: target.key });
    } else {
      gearStrips.push({ op: 'strip', key: g.slot_key });
      shed.push({ worn_key: g.slot_key, item_uuid: g.item_uuid, quality: g.quality });
    }
  }

  // 3. kit gear: the occupied candidate of its point, else the outermost
  const gearDress: EquipStep[] = [];
  const railDress: EquipStep[] = [];
  for (const kg of kitGear) {
    const group = byPoint.get(kg.slot_key) ?? [];
    if (group.length === 0) {
      missing.push({ kit_key: kg.slot_key, item_uuid: kg.item_uuid, quality: kg.quality, reason: 'no point' });
      continue;
    }
    const target = group.find((c) => occupant.has(c.key)) ?? group[0]!;
    const sitting = occupant.get(target.key);
    if (sitting && sameGear(sitting, kg)) {
      kept.push(kg.slot_key);
      continue;
    }
    const unit = resolve(kg);
    if (!unit.ok) {
      missing.push({ kit_key: kg.slot_key, item_uuid: kg.item_uuid, quality: kg.quality, reason: 'not here' });
      continue;
    }
    if (sitting) {
      // displaced: a re-homed occupant is stripped at its OLD key
      // instead of moving first; a surviving one at its own key
      const mv = moves.findIndex((m) => m.to === target.key);
      if (mv >= 0) {
        gearStrips.push({ op: 'strip', key: moves[mv]!.from });
        moves.splice(mv, 1);
      } else {
        gearStrips.push({ op: 'strip', key: target.key });
      }
    }
    occupant.set(target.key, kg);
    gearDress.push({ op: 'dress', worn_key: target.key, kit_key: kg.slot_key, holding_id: unit.holding });
    for (const rail of kitRails) {
      if (!rail.slot_key.startsWith(`${kg.slot_key}/`)) continue;
      const unitR = resolve(rail);
      if (!unitR.ok) {
        missing.push({ kit_key: rail.slot_key, item_uuid: rail.item_uuid, quality: rail.quality, reason: 'not here' });
        continue;
      }
      const ord = rail.slot_key.slice(kg.slot_key.length + 1);
      railDress.push({
        op: 'dress', worn_key: `${target.key}/${ord}`, kit_key: rail.slot_key, holding_id: unitR.holding,
      });
    }
  }

  // 4. emit: strips of gear, the re-homes, strips of swapped roots,
  // then dresses — roots, gear, rails. A strip deletes by prefix, so
  // children leave before their root goes.
  const steps: EquipStep[] = [...gearStrips];
  if (moves.length > 0) steps.push({ op: 'rehome', moves });
  for (const root of replacedRoots) steps.push({ op: 'strip', key: root });
  steps.push(...rootDress, ...gearDress, ...railDress);
  return { steps, missing, shed, kept };
}

/** which located kits list a holding — the Stash reminder */
export function kitMembership(
  kits: readonly { id: string; name: string; location_uuid: string | null }[],
  slots: readonly LockerSlotRow[],
): Map<number, string[]> {
  const kitName = new Map(
    kits.filter((k) => k.location_uuid !== null).map((k) => [k.id, k.name || '(unnamed kit)']),
  );
  const by = new Map<number, string[]>();
  for (const s of slots) {
    if (s.holding_id === null) continue;
    const name = kitName.get(s.kit_id);
    if (name === undefined) continue;
    const list = by.get(s.holding_id) ?? [];
    if (!list.includes(name)) list.push(name);
    by.set(s.holding_id, list);
  }
  return by;
}

export interface KitLine {
  key: string;
  group: 'Armor' | 'Weapons' | 'Utility';
  label: string;
  item: ItemRow | null;
  name: string;
  quality: number | null;
  source: 'stash' | 'loose';
  /** stash lines only: the unit sits at the kit's location, or left */
  where: 'here' | 'away' | null;
  rails: KitLine[];
}

/** a stowed kit's lines, grouped and labelled like the worn panel */
export function kitContents(
  rows: readonly LockerSlotRow[],
  kitLocation: string,
  itemsByUuid: ReadonlyMap<string, ItemRow>,
  holdingsById: ReadonlyMap<number, HoldingRow>,
): KitLine[] {
  const line = (r: LockerSlotRow, group: KitLine['group'], label: string): KitLine => {
    const item = itemsByUuid.get(r.item_uuid) ?? null;
    const h = r.holding_id !== null ? holdingsById.get(r.holding_id) : undefined;
    return {
      key: r.slot_key,
      group,
      label,
      item,
      name: item?.name ?? '(unknown item)',
      quality: r.quality,
      source: r.from_stash ? 'stash' : 'loose',
      where: r.from_stash ? (h && h.location_uuid === kitLocation ? 'here' : 'away') : null,
      rails: [],
    };
  };
  const out: KitLine[] = [];
  for (const def of BODY_SLOTS) {
    const r = rows.find((x) => x.slot_key === def.key);
    if (r) out.push(line(r, 'Armor', def.label));
  }
  // the page's order: stowed weapons, the sidearm, the utility loops,
  // the gadget loop
  const rank = (key: string) =>
    key.startsWith('wep_stocked') ? 0 : key === 'wep_sidearm' ? 1 : key.startsWith('utility_') ? 2 : 3;
  const gear = rows
    .filter((r) => !isBodyKey(r.slot_key) && !r.slot_key.includes('/'))
    .sort((a, b) => rank(a.slot_key) - rank(b.slot_key) || a.slot_key.localeCompare(b.slot_key));
  let weapons = 0;
  let utils = 0;
  for (const r of gear) {
    const base = pointLabel(r.slot_key);
    const group: KitLine['group'] = base === 'Weapon' || base === 'Sidearm' ? 'Weapons' : 'Utility';
    const label =
      base === 'Weapon' ? `Weapon ${++weapons}` : base === 'Utility' ? `Utility ${++utils}` : base;
    const l = line(r, group, label);
    l.rails = rows
      .filter((x) => x.slot_key.startsWith(`${r.slot_key}/`))
      .sort((a, b) => a.slot_key.localeCompare(b.slot_key))
      .map((x) => line(x, group, 'rail'));
    out.push(l);
  }
  return out;
}
