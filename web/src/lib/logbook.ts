/**
 * Logbook (feature 056): what the desktop app read from the game's own
 * log and telemetry, with the player's consent. Pure helpers — the
 * words the chip and Settings show.
 */

/** The closed list of event kinds, in the order Settings counts them. */
export const LOGBOOK_KINDS = [
  'location',
  'balance',
  'ship_boarded',
  'ship_left',
  'ship_called',
  'ship_stored',
  'item_moved',
  'cargo_left',
  'purchase',
  'sale',
  'commodity_trade',
  'ore_sale',
  'transfer',
  'commodity_listing',
  'session',
] as const;
export type LogbookKind = (typeof LOGBOOK_KINDS)[number];

export const KIND_LABEL: Record<LogbookKind, string> = {
  location: 'Location changes',
  balance: 'Balance changes',
  ship_boarded: 'Ships boarded',
  ship_left: 'Ships left',
  ship_called: 'Ships called',
  ship_stored: 'Ships stored',
  item_moved: 'Items moved',
  cargo_left: 'Cargo taken down an elevator',
  purchase: 'Shop purchases',
  sale: 'Shop sales',
  commodity_trade: 'Commodity trades',
  ore_sale: 'Ore sales at a refinery',
  transfer: 'aUEC transfers',
  commodity_listing: 'Commodity terminal listings',
  session: 'Game and universe sessions',
};

/** How long the server keeps history; current state is not history. */
export const LOGBOOK_DAYS = 90;

const trim = (s: string) => (s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s);

/**
 * A balance at a glance: one decimal at most, trailing zero dropped —
 * 11300000 → "11.3M", 900000 → "900k", 50400 → "50.4k", 742 → "742".
 * The exact figure goes in the tooltip.
 */
export function formatBalance(n: number): string {
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 999_950_000) return `${sign}${trim((abs / 1_000_000_000).toFixed(1))}B`;
  if (abs >= 999_950) return `${sign}${trim((abs / 1_000_000).toFixed(1))}M`;
  if (abs >= 1_000) return `${sign}${trim((abs / 1_000).toFixed(1))}k`;
  return `${sign}${Math.round(abs)}`;
}

/** 10062299 → "10,062,299 aUEC". */
export const exactBalance = (n: number): string => `${Math.round(n).toLocaleString('en-US')} aUEC`;

/** "now", "14 min", "3 h", "2 d" — how old a reading is. */
export function ageWords(iso: string | null | undefined, now: number = Date.now()): string {
  if (!iso) return '';
  const minutes = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h`;
  return `${Math.floor(hours / 24)} d`;
}

/**
 * The game's location code as a place name. Known codes come from
 * `game_place_codes`; an unknown one is shown as the game wrote it
 * ("RR_ARC_L1" → "RR ARC L1"); a place known only by its number
 * ("#3170699229") is "Unknown place".
 */
export function placeName(code: string | null | undefined, names: Record<string, string>): string {
  if (!code) return '';
  if (names[code]) return names[code];
  if (code.startsWith('#')) return 'Unknown place';
  return code.replace(/^Stanton\d+_|^Pyro\d+_/, '').replace(/_/g, ' ');
}

const num = (v: unknown): string => (typeof v === 'number' ? Math.round(v).toLocaleString('en-US') : '?');
const str = (v: unknown): string => (typeof v === 'string' && v ? v : '?');
const at = (shop: unknown): string => (typeof shop === 'string' && shop ? ` at ${shop.replace(/_/g, ' ')}` : '');

/** [{scu: 8, count: 2}, {scu: 1, count: 3}] → "2 × 8 SCU, 3 × 1 SCU". */
function boxWords(boxes: unknown): string {
  if (!Array.isArray(boxes)) return '';
  return (boxes as Array<{ scu?: number; count?: number }>).map((b) => `${b.count} × ${b.scu} SCU`).join(', ');
}

const INVENTORY: Record<string, string> = {
  location: 'local inventory',
  container: 'a container',
  player: 'yourself',
  none: 'nowhere',
};
const inventory = (v: unknown): string => {
  const kind = (v as { kind?: string } | null)?.kind ?? '';
  return INVENTORY[kind] ?? (kind || '?');
};

/**
 * One event in words, as the owner reads their own logbook (so the
 * other side of a transfer and a ship's owner are named — they are
 * part of what the player agreed to keep). Item names are the game's
 * own class names; the log gives nothing friendlier.
 */
export function eventWords(kind: LogbookKind, p: Record<string, unknown>, names: Record<string, string>): string {
  const place = () => placeName(typeof p.code === 'string' ? p.code : null, names) || 'an unknown place';
  switch (kind) {
    case 'location':
      return p.phase === 'left' ? `Left ${place()}` : `Arrived at ${place()}`;
    case 'balance': {
      const delta = typeof p.delta === 'number' && p.delta !== 0 ? ` (${p.delta > 0 ? '+' : '−'}${num(Math.abs(p.delta))})` : '';
      return `${num(p.balance)} aUEC${delta}`;
    }
    case 'ship_boarded':
      return `Boarded ${str(p.ship)}${p.owner ? ` (${str(p.owner)}’s)` : ''}`;
    case 'ship_left':
      return `Left ${str(p.ship)}${p.owner ? ` (${str(p.owner)}’s)` : ''}`;
    case 'ship_called':
      return 'Called a ship';
    case 'ship_stored':
      return 'Stored a ship';
    case 'item_moved':
      return `${num(p.amount)} × ${str(p.item)}: ${inventory(p.from)} → ${inventory(p.to)}`;
    case 'cargo_left': {
      const boxed = typeof p.stacks_loaded === 'number' && p.stacks_loaded > 0 ? `, ${p.stacks_loaded} stack(s) boxed first` : '';
      return `${num(p.tiles)} tile(s) taken down the elevator at ${place()}${boxed}`;
    }
    case 'purchase':
    case 'sale': {
      const to = p.to === 'worn' ? ' → a worn container' : p.to === 'local' ? ' → local inventory' : '';
      return `${kind === 'purchase' ? 'Bought' : 'Sold'} ${num(p.quantity)} × ${str(p.item)} for ${num(p.total ?? p.price)} aUEC${at(p.shop)}${to}`;
    }
    case 'commodity_trade':
      // the quantity, not the box list: the terminal's box list follows a
      // stale selection and counts a partly filled box as a full one
      return p.direction === 'sold'
        ? `Sold ${typeof p.boxes_total === 'number' ? `${p.boxes_total} SCU` : boxWords(p.boxes) || 'cargo'} for ${num(p.total)} aUEC${at(p.shop)}`
        : `Bought ${str(String(p.scu ?? ''))} SCU for ${num(p.total)} aUEC${at(p.shop)}`;
    case 'ore_sale':
      return `Sold ore${at(p.shop)}`;
    case 'transfer':
      return p.direction === 'received'
        ? `Received ${num(p.amount)} aUEC${p.counterparty ? ` from ${str(p.counterparty)}` : ''}`
        : `Sent ${num(p.amount)} aUEC${p.counterparty ? ` to ${str(p.counterparty)}` : ''}`;
    case 'commodity_listing':
      return `Terminal listing${at(p.shop)}: ${boxWords(p.boxes) || 'no boxes'}`;
    case 'session':
      if (p.phase === 'started') return 'Game started';
      if (p.phase === 'joined') return 'Entered the universe';
      if (p.phase === 'left') return 'Left the universe';
      return p.clean === false ? 'Game ended without closing (its log stops here)' : 'Game closed';
  }
}

/** A short word for the kind column of the event list. */
export const KIND_SHORT: Record<LogbookKind, string> = {
  location: 'location',
  balance: 'balance',
  ship_boarded: 'ship',
  ship_left: 'ship',
  ship_called: 'ship',
  ship_stored: 'ship',
  item_moved: 'item',
  cargo_left: 'cargo',
  purchase: 'purchase',
  sale: 'sale',
  commodity_trade: 'commodity',
  ore_sale: 'ore sale',
  transfer: 'transfer',
  commodity_listing: 'listing',
  session: 'session',
};
