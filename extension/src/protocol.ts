/**
 * What Bosun's page and the extension say to each other (074).
 *
 * The page reads ONE thing from the extension: the mark, a JSON
 * attribute on the page's root element. The extension takes ONE thing
 * from the page: a hand-over, posted to the page's own window.
 *
 * web/src/lib/handover.ts and web/src/lib/extension.ts hold the web
 * side's copy of these shapes: the two packages share no code.
 */

/** the attribute on <html> */
export const MARK_ATTRIBUTE = 'data-bosun-extension';

export interface Mark {
  version: string;
  integrations: Record<string, { on: boolean; protocol: number }>;
}

/** page → extension */
export interface HandoverMessage {
  bosun: 'handover';
  id: string;
  integration: string;
  protocol: number;
  payload: unknown;
}

export type Refusal = 'off' | 'too-old' | 'malformed' | 'unknown';

/** extension → page */
export interface HandoverAnswer {
  bosun: 'handover-answer';
  id: string;
  answer: 'accepted' | 'refused';
  reason?: Refusal;
}

/** a ship's loadout as Bosun's page gives it (protocol 1) */
export interface Handover {
  ship: {
    /** Bosun's id for the ship: tells ships apart, says nothing about the player */
    id: string;
    /** the player's name for it, or the model's when there is none */
    name: string;
    /** the hull's class name, as the game has it */
    hullClass: string;
    /** the model's name, for the entry's own "which ship" field */
    hullName: string;
  };
  ports: HandoverPort[];
}

export interface HandoverPort {
  /** port names from the hull down */
  path: string[];
  /** null = left empty on purpose */
  itemClass: string | null;
  /** the hull's own part, unchanged: said so that a port only Bosun
   * knows can be passed over without a word */
  stock: boolean;
  /** only for a crafted part: slot name → quality 0–1000 */
  craft?: Record<string, number>;
}

const NAME = /^[A-Za-z0-9_.\- ]{1,120}$/;
const CLASS = /^[A-Za-z0-9_.\-]{1,120}$/;
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** the hand-over, or null when it is not one. The page checked its own
 * loadout; this checks the SHAPE again, because the extension trusts
 * nothing it is handed. */
export function parseHandover(raw: unknown): Handover | null {
  if (!isObject(raw) || !isObject(raw.ship) || !Array.isArray(raw.ports)) return null;
  const { id, name, hullClass, hullName } = raw.ship;
  if (typeof id !== 'string' || id.length < 1 || id.length > 100) return null;
  if (typeof name !== 'string' || name.length < 1 || name.length > 120) return null;
  if (typeof hullName !== 'string' || hullName.length < 1 || hullName.length > 120) return null;
  if (typeof hullClass !== 'string' || !CLASS.test(hullClass)) return null;
  if (raw.ports.length > 400) return null;
  const ports: HandoverPort[] = [];
  for (const p of raw.ports) {
    if (!isObject(p) || !Array.isArray(p.path) || p.path.length < 1 || p.path.length > 6) return null;
    if (!p.path.every((s): s is string => typeof s === 'string' && NAME.test(s))) return null;
    if (p.itemClass !== null && (typeof p.itemClass !== 'string' || !CLASS.test(p.itemClass))) return null;
    if (typeof p.stock !== 'boolean') return null;
    const port: HandoverPort = { path: [...p.path], itemClass: p.itemClass, stock: p.stock };
    if (p.craft !== undefined) {
      if (!isObject(p.craft) || p.itemClass === null) return null;
      const slots = Object.entries(p.craft);
      if (slots.length < 1 || slots.length > 12) return null;
      const craft: Record<string, number> = {};
      for (const [slot, q] of slots) {
        if (slot.length < 1 || slot.length > 60) return null;
        if (typeof q !== 'number' || !Number.isInteger(q) || q < 0 || q > 1000) return null;
        craft[slot] = q;
      }
      port.craft = craft;
    }
    ports.push(port);
  }
  return { ship: { id, name, hullClass, hullName }, ports };
}
