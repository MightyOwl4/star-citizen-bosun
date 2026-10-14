/**
 * Patch identity (feature 016). A patch is the SHORT game version
 * ("4.10"); full build strings ("4.10.0-LIVE.12345678") belong to a
 * patch by prefix. On patch day the wizard stamps the short version
 * until the synced snapshot brings the full build string — both must
 * group together everywhere (trade demarcation, stash badges).
 */

/** "4.9.0-LIVE.12232306" → "4.9"; "4.10" → "4.10". Unparsable input
 * returns verbatim — a weird stamp still groups with itself. */
export function patchOf(build: string): string {
  const m = /^(\d+)\.(\d+)/.exec(build.trim());
  return m ? `${m[1]}.${m[2]}` : build.trim();
}

export function samePatch(a: string, b: string): boolean {
  return patchOf(a) === patchOf(b);
}

const numericPatch = (s: string): number[] | null => {
  const p = patchOf(s);
  return /^\d+(\.\d+)*$/.test(p) ? p.split('.').map(Number) : null;
};

/** the leading dotted-number run of a version/build string:
 * "4.10.1-LIVE.12660092" → [4,10,1]; junk → null */
const numericBuild = (s: string): number[] | null => {
  const m = /^\d+(\.\d+)*/.exec(s.trim());
  return m ? m[0].split('.').map(Number) : null;
};

const newer = (a: number[], b: number[]): boolean => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const da = a[i] ?? 0;
    const db = b[i] ?? 0;
    if (da !== db) return da > db;
  }
  return false;
};

/** Is `a` a strictly newer patch than `b`? Non-numeric identities are
 * never "newer" — a junk feed value must not raise the banner. */
/**
 * Crafting landed in Alpha 4.7 "Welcome to the Rock" (2026-03-24) —
 * no crafted item can predate it, so patch pickers for crafted gear
 * start here.
 */
export const CRAFTING_SINCE = '4.7';

/** every patch from `since` through `current`, same major only:
 * patchRange('4.7', '4.9.0-LIVE.x') → ['4.7', '4.8', '4.9']. A major
 * jump returns [] — by then the synced versions carry the list. */
export function patchRange(since: string, current: string): string[] {
  const a = numericPatch(since);
  const b = numericPatch(current);
  if (a === null || b === null || a[0] !== b[0] || (b[1] ?? 0) < (a[1] ?? 0)) return [];
  const out: string[] = [];
  for (let m = a[1] ?? 0; m <= (b[1] ?? 0); m++) out.push(`${a[0]}.${m}`);
  return out;
}

export function patchNewer(a: string, b: string): boolean {
  const pa = numericPatch(a);
  const pb = numericPatch(b);
  return pa !== null && pb !== null && newer(pa, pb);
}

/** Is `a` a strictly newer VERSION than `b` — full precision, where
 * patchNewer compares patch identity. A point release counts: 4.10.2
 * is newer than 4.10.1 (and than a bare "4.10"), because CIG wipes on
 * point releases too (4.10.2, 2026-10). Junk is never "newer". */
export function buildNewer(a: string, b: string): boolean {
  const pa = numericBuild(a);
  const pb = numericBuild(b);
  return pa !== null && pb !== null && newer(pa, pb);
}
