/**
 * The saved loadout the SPViewer integration writes (074). Pure: no
 * browser, no storage. Given the hand-over, what the open SPViewer
 * page says about the hull's ports, and the entry that is already
 * there (if any), it answers the entry to write and what could not be
 * carried over.
 *
 * What SPViewer's own code does with an entry, read from its public
 * script on 2026-12-29:
 *  - a port's key is "<number>-<port names from the top, run
 *    together>", the number being the top port's place in SPViewer's
 *    list for that category;
 *  - a category named in the entry replaces that whole category, so
 *    every port of a category we touch is written;
 *  - an item is looked up again by its class name; only the craft
 *    qualities are taken from the entry besides.
 */
import type { Handover, HandoverPort } from '../../protocol';

/** what the page says: per category (SPViewer's own word for it,
 * "cooler", "weapongun", …) the keys of its ports and the class name
 * sitting on each, and the class names SPViewer knows for it */
export interface PageRead {
  vehicleClassName: string;
  /** the game version SPViewer is showing */
  patch: string;
  categories: Record<string, Record<string, string | null>>;
  items: Record<string, string[]>;
}

export type LoadoutData = Record<string, unknown>;

export interface NotCarried {
  /** the port, by its names from the hull down */
  port: string;
  /** the component's class name, when it is the component that failed */
  item: string | null;
  reason: 'port' | 'item';
}

export interface BuiltEntry {
  loadoutData: LoadoutData;
  carried: number;
  notCarried: NotCarried[];
}

/** SPViewer's category word → the field of a saved loadout it lives in */
const FIELD: Record<string, string> = {
  weapongun: 'selectedPilotWeapons',
  mannedturret: 'selectedMannedTurret',
  remoteturret: 'selectedRemoteTurret',
  pdcturret: 'selectedPDCTurret',
  missile: 'selectedMissilesRacks',
  emp: 'selectedEMP',
  qed: 'selectedQED',
  mining: 'selectedMining',
  salvage: 'selectedSalvage',
  refueling: 'selectedRefueling',
  utility: 'selectedUtility',
  shield: 'selectedShields',
  cooler: 'selectedCoolers',
  lifesupport: 'selectedLifeSupport',
  flightblade: 'selectedFlightBlade',
  radar: 'selectedRadar',
  cargoorepod: 'selectedOrePod',
  cargofueltank: 'selectedCargoFuelTank',
  module: 'selectedModule',
  paint: 'selectedPaints',
  flair: 'selectedFlairs',
  powerplant: 'selectedPowerPlants',
  quantumdrive: 'selectedQuantumDrive',
};

export const fieldFor = (category: string): string | undefined => FIELD[category.toLowerCase()];

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** "3-hardpoint_gun_lefthardpoint_class_2" → ["3", "hardpoint_gun_lefthardpoint_class_2"] */
function splitKey(key: string): [number: string, names: string] | null {
  const dash = key.indexOf('-');
  if (dash < 1 || !/^\d+$/.test(key.slice(0, dash))) return null;
  return [key.slice(0, dash), key.slice(dash + 1)];
}

interface Placed {
  category: string;
  key: string;
}

/**
 * Where a handed-over port sits on SPViewer's page:
 *  1. a port whose names, run together, are exactly the path;
 *  2. a port under one that is there (the modules of a laser the stock
 *     ship does not carry): the parent's number, the full path;
 *  3. the one port on the page that ends in the path's last name (a
 *     jump drive, which SPViewer hangs under the quantum drive).
 * Otherwise nowhere.
 */
export function place(path: readonly string[], page: PageRead): Placed | null {
  const whole = path.join('').toLowerCase();
  const tails: Placed[] = [];
  const leaf = path[path.length - 1].toLowerCase();
  let under: Placed | null = null;
  let underLength = 0;
  for (const [category, ports] of Object.entries(page.categories)) {
    if (!fieldFor(category)) continue;
    for (const key of Object.keys(ports)) {
      const split = splitKey(key);
      if (!split) continue;
      const names = split[1].toLowerCase();
      if (names === whole) return { category, key };
      for (let n = path.length - 1; n >= 1; n--) {
        const head = path.slice(0, n).join('').toLowerCase();
        if (names === head && n > underLength) {
          under = { category, key: `${split[0]}-${split[1]}${path.slice(n).join('')}` };
          underLength = n;
        }
      }
      if (names.endsWith(leaf)) tails.push({ category, key });
    }
  }
  if (under) return under;
  return path.length === 1 && tails.length === 1 ? tails[0] : null;
}

function itemFor(port: HandoverPort, key: string): Record<string, unknown> | null {
  if (port.itemClass === null) return null;
  const item: Record<string, unknown> = { className: port.itemClass };
  if (port.craft) {
    const qualities = Object.values(port.craft);
    // SPViewer keeps the mean of the slots beside them and shows it
    // as the part's quality badge; without it the badge reads 500
    // whatever the slots say (seen 2026-12-29)
    const mean = qualities.reduce((sum, q) => sum + q, 0) / qualities.length;
    item[`craftProperties_${key}`] = { ...port.craft, globalQuality: mean };
  }
  return item;
}

export function buildEntry(handover: Handover, page: PageRead, existing: LoadoutData | null): BuiltEntry {
  const notCarried: NotCarried[] = [];
  const touched = new Map<string, Map<string, Record<string, unknown> | null>>();
  let carried = 0;

  for (const port of handover.ports) {
    const at = place(port.path, page);
    if (!at) {
      // a port only Bosun knows: nothing is said unless the player put something there
      if (!port.stock) notCarried.push({ port: port.path.join(' › '), item: port.itemClass, reason: 'port' });
      continue;
    }
    const known = page.items[at.category];
    if (port.itemClass !== null && known && !known.some((c) => c.toLowerCase() === port.itemClass!.toLowerCase())) {
      if (!port.stock) notCarried.push({ port: port.path.join(' › '), item: port.itemClass, reason: 'item' });
      continue;
    }
    if (!touched.has(at.category)) touched.set(at.category, new Map());
    touched.get(at.category)!.set(at.key, itemFor(port, at.key));
    carried += 1;
  }

  const loadoutData: LoadoutData = existing ? { ...existing } : {};
  for (const [category, ports] of touched) {
    const field = fieldFor(category)!;
    const was = loadoutData[field];
    // every port of the category: the entry's own where it has one,
    // otherwise what the page has there, then Bosun's on top
    const all: Record<string, unknown> = isObject(was) ? { ...was } : {};
    for (const [key, className] of Object.entries(page.categories[category] ?? {})) {
      if (!(key in all)) all[key] = className === null ? null : { className };
    }
    for (const [key, item] of ports) all[key] = item;
    loadoutData[field] = all;
  }
  return { loadoutData, carried, notCarried };
}

/** "Bosun — M80", then "Bosun — M80 - 2", … past the names taken on that hull */
export function entryName(shipName: string, taken: readonly string[]): string {
  const base = `Bosun — ${shipName.trim()}`;
  const has = (n: string): boolean => taken.some((t) => t.toLowerCase() === n.toLowerCase());
  if (!has(base)) return base;
  for (let n = 2; ; n++) {
    const numbered = `${base} - ${n}`;
    if (!has(numbered)) return numbered;
  }
}

/** the summary figures SPViewer's list will not draw a row without;
 * "N/A" until the player saves the loadout again in SPViewer */
export function blankPerfs(): Record<string, unknown> {
  const na = 'N/A';
  return {
    weapons: {
      sustainedDPSDuration: 10,
      pilot: { sustained: na, burst: na, alpha: na },
      crew: { sustained: na, burst: na, alpha: na },
      emp: na,
      missiles: na,
    },
    shield: { pool: na, regen: na },
    cooler: { units: na },
    powerplant: { segments: na },
    quantumdrive: { speed: na, range: na },
    weight: na,
  };
}
