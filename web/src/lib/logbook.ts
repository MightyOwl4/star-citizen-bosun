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
  'refinery_order',
  'transfer',
  'commodity_listing',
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
  refinery_order: 'Refinery orders',
  transfer: 'aUEC transfers',
  commodity_listing: 'Commodity terminal listings',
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
