/**
 * Hero-sized image (027): the catalog stores card-sized thumbs. The
 * wiki's thumbs are PRE-RENDERED into a bucket (a missing width is a
 * 404, not an on-demand render), so the hero walks a ladder of
 * candidates and the <img> advances on error: 1600 px → 1200 px →
 * the original file → the stored thumb. Other hosts (cstone renders
 * are already full-size) get the stored URL only.
 */
const WIKI_THUMB =
  /^(https?:\/\/media\.starcitizen\.tools)\/thumb\/([^/]+\/[^/]+\/[^/]+)\/(\d+)(px-.+)$/;

export const HERO_WIDTHS: readonly number[] = [1600, 1200];

export function heroImageCandidates(url: string | null): string[] {
  if (!url) return [];
  const m = WIKI_THUMB.exec(url);
  if (!m) return [url];
  const [, host, file, , tail] = m;
  const out = HERO_WIDTHS.map((w) => `${host}/thumb/${file}/${w}${tail}`);
  out.push(`${host}/${file}`);
  if (!out.includes(url)) out.push(url);
  return out;
}

/** the first candidate — what the hero tries before any error */
export function heroImageUrl(url: string | null): string | null {
  return heroImageCandidates(url)[0] ?? null;
}
