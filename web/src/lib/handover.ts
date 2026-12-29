/**
 * A ship's loadout as Bosun hands it to the extension (074). Pure;
 * the ship page and the shared ship page both feed it the same view
 * of a loadout they already draw.
 *
 * Every port the page shows is handed over, changed or not, so the
 * two sites cannot disagree about what "stock" is. Bosun answers for
 * what it hands over: each part is checked against the Catalog here,
 * and a part that fails is handed over as the port's stock part and
 * named to the player — never as it is.
 *
 * Crafted means: the part has slot qualities. A part with one quality
 * (fitted loose, bought at a shop at 500) and the hull's own parts go
 * over uncrafted.
 *
 * The shapes are the page's copy of extension/src/protocol.ts.
 */
import { slotAccepts, type SlotView } from '@/lib/loadout';
import type { BlueprintRow, SlotRow, VehiclePortRow } from '@/types/crafting';

export interface HandoverPort {
  /** port names from the hull down */
  path: string[];
  /** null = left empty on purpose */
  itemClass: string | null;
  /** the hull's own part, unchanged */
  stock: boolean;
  /** only for a crafted part: slot name → quality 0–1000 */
  craft?: Record<string, number>;
}

export interface Handover {
  ship: { id: string; name: string; hullClass: string; hullName: string };
  ports: HandoverPort[];
}

export type HeldBackReason =
  /** the part is not in the current game data, or has no class name there */
  | 'unknown'
  /** wrong type or size for the port */
  | 'fit'
  /** a slot quality for a slot the part's blueprint does not have */
  | 'slot'
  /** a quality outside 0–1000 */
  | 'quality';

export interface HeldBack {
  /** the port, as the page names it */
  port: string;
  /** the part, as the page names it */
  part: string;
  reason: HeldBackReason;
}

export interface HandoverInput {
  ship: { id: string; name: string };
  vehicle: { name: string; class_name: string | null } | null;
  views: readonly SlotView[];
  ports: readonly VehiclePortRow[];
  /** slot key → blueprint slot ordinal → quality, for crafted parts */
  mixBySlotKey: ReadonlyMap<string, ReadonlyMap<number, number>>;
  blueprints: readonly BlueprintRow[];
  blueprintSlots: readonly SlotRow[];
}

export interface HandoverOutput {
  /** null when the hull itself cannot be named to the other site */
  handover: Handover | null;
  heldBack: HeldBack[];
}

export const HELD_BACK_TEXT: Record<HeldBackReason, string> = {
  unknown: 'is not in the current game data',
  fit: 'does not fit this port',
  slot: 'has a craft level for a slot its blueprint does not have',
  quality: 'has a quality outside 0–1000',
};

const goodQuality = (q: number): boolean => Number.isInteger(q) && q >= 0 && q <= 1000;

export function buildHandover(input: HandoverInput): HandoverOutput {
  const { ship, vehicle, views, ports, mixBySlotKey, blueprints, blueprintSlots } = input;
  if (!vehicle?.class_name) return { handover: null, heldBack: [] };

  const byOrdinal = new Map(ports.map((p) => [p.ordinal, p]));
  const pathOf = (key: string, slotName: string): string[] | null => {
    const [portOrdinal, module] = key.split('/');
    let port = byOrdinal.get(Number(portOrdinal));
    if (!port) return null;
    const path: string[] = [];
    for (let hops = 0; port && hops < 12; hops++) {
      path.unshift(port.name);
      port = port.parent_ordinal === null ? undefined : byOrdinal.get(port.parent_ordinal);
    }
    // a module slot sits on the part fitted to the port
    return module === undefined ? path : [...path, slotName];
  };

  const blueprintByItem = new Map<string, string>();
  for (const b of blueprints) if (!blueprintByItem.has(b.output_item_uuid)) blueprintByItem.set(b.output_item_uuid, b.uuid);
  const slotNames = new Map<string, Map<number, string>>();
  for (const s of blueprintSlots) {
    if (s.name === null) continue;
    if (!slotNames.has(s.blueprint_uuid)) slotNames.set(s.blueprint_uuid, new Map());
    slotNames.get(s.blueprint_uuid)!.set(s.ordinal, s.name);
  }

  const out: HandoverPort[] = [];
  const heldBack: HeldBack[] = [];

  for (const { slot, equipped } of views) {
    if (slot.container) continue; // a mount listed for orientation
    const path = pathOf(slot.key, slot.name);
    if (!path) continue;
    const stockClass = slot.stock?.class ?? null;
    const asStock = (): void => {
      // no class name for the stock part: the port is left to the other site
      if (stockClass) out.push({ path, itemClass: stockClass, stock: true });
    };

    if (!equipped) {
      // emptied on purpose where the hull carries a part; a port that
      // is simply bare is not a change
      out.push({ path, itemClass: null, stock: slot.stock === null && slot.stockName === null });
      continue;
    }
    if (equipped.source === 'stock') {
      asStock();
      continue;
    }

    const item = equipped.item;
    const hold = (reason: HeldBackReason): void => {
      heldBack.push({ port: slot.name, part: equipped.name, reason });
      asStock();
    };
    if (!item || !item.class) {
      hold('unknown');
      continue;
    }
    if (!slotAccepts(slot, item)) {
      hold('fit');
      continue;
    }
    if (equipped.quality !== null && !goodQuality(equipped.quality)) {
      hold('quality');
      continue;
    }

    const mix = equipped.source === 'stash' ? mixBySlotKey.get(slot.key) : undefined;
    if (!mix || mix.size === 0) {
      out.push({ path, itemClass: item.class, stock: false });
      continue;
    }
    const names = slotNames.get(blueprintByItem.get(item.uuid) ?? '');
    const craft: Record<string, number> = {};
    let failed: HeldBackReason | null = null;
    for (const [ordinal, quality] of mix) {
      const name = names?.get(ordinal);
      if (name === undefined) failed = 'slot';
      else if (!goodQuality(quality)) failed = 'quality';
      else craft[name] = quality;
      if (failed) break;
    }
    if (failed) {
      hold(failed);
      continue;
    }
    out.push({ path, itemClass: item.class, stock: false, craft });
  }

  return {
    handover: {
      ship: {
        id: ship.id,
        name: ship.name.trim() || vehicle.name,
        hullClass: vehicle.class_name,
        hullName: vehicle.name,
      },
      ports: out,
    },
    heldBack,
  };
}
