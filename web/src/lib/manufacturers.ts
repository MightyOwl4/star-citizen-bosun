/**
 * Manufacturer short names (027): the wiki gives the full name and a
 * four-letter code; neither is what players say. "RSI", "MISC" are
 * the code; "Aegis", "Drake", "Origin" are the first word; a few are
 * neither. Unknown → the full name.
 */
const SHORT: Record<string, string> = {
  AEGS: 'Aegis',
  ANVL: 'Anvil',
  XNAA: 'Aopoa',
  ARGO: 'Argo',
  BANU: 'Banu',
  CNOU: 'C.O.',
  CRUS: 'Crusader',
  DRAK: 'Drake',
  ESPR: 'Esperia',
  GAMA: 'Gatac',
  GLSN: "Grey's Market",
  GRIN: 'Greycat',
  KRIG: 'Kruger',
  MRAI: 'Mirai',
  MISC: 'MISC',
  ORIG: 'Origin',
  RSI: 'RSI',
  TMBL: 'Tumbril',
  VNCL: 'Vanduul',
};

export function manufacturerShort(code: string | null, fullName: string | null): string | null {
  if (code && SHORT[code]) return SHORT[code];
  return fullName;
}
