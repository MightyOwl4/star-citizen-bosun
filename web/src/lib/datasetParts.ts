/**
 * How much of Bosun's game data describes the live game (073). The
 * Catalog is one snapshot per wiki build, but crafting inside it comes
 * from a faster source and can be a patch ahead; the header chip shows
 * the live game's version and, along its bottom edge, how many of three
 * equal parts have caught up with it.
 */

/** "4.10.3-LIVE.13165946" / "5.0.0-live.13486822" → "4.10.3" / "5.0.0" */
export function shortBuild(build: string): string {
  return build.split('-')[0] || build;
}

function numbers(version: string): number[] {
  return shortBuild(version)
    .split('.')
    .map((n) => Number.parseInt(n, 10))
    .map((n) => (Number.isFinite(n) ? n : 0));
}

/** <0, 0, >0 like a comparator; "5.0" and "5.0.0" are the same version */
export function compareVersions(a: string, b: string): number {
  const x = numbers(a);
  const y = numbers(b);
  for (let i = 0; i < Math.max(x.length, y.length); i += 1) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

export interface DatasetPart {
  key: 'crafting' | 'items' | 'mining';
  label: string;
  /** the build this part describes, in full */
  build: string;
  /** who it comes from, for the drill-down */
  from: string;
  /** it describes the live game's version (or a newer one) */
  current: boolean;
}

export interface DatasetStatus {
  /** the live game's short version — the chip's label */
  live: string;
  /** false when the patch watch had no reading and the newest build
   * any part describes stands in for it */
  liveKnown: boolean;
  parts: DatasetPart[];
  /** how many parts are current, of parts.length */
  synced: number;
}

const SOURCE_NAMES: Record<string, string> = { scmdb: 'SCMDB', wiki: 'the SC Wiki' };

export function datasetStatus(input: {
  /** the snapshot's own build (items, ships, mining) */
  snapshotBuild: string;
  /** the build the snapshot's crafting describes, when recorded */
  craftingBuild: string | null;
  craftingSource: string | null;
  /** the live game's short version from the patch watch, if any */
  liveVersion: string | null;
}): DatasetStatus {
  const craftingBuild = input.craftingBuild ?? input.snapshotBuild;
  const newest =
    compareVersions(craftingBuild, input.snapshotBuild) > 0 ? craftingBuild : input.snapshotBuild;
  // a watch that lags the data (it reads a public feed) never makes
  // the data look ahead of the game: the newer of the two is "live"
  const liveKnown = input.liveVersion !== null && input.liveVersion !== '';
  const live =
    liveKnown && compareVersions(input.liveVersion!, newest) >= 0
      ? input.liveVersion!
      : shortBuild(newest);
  const part = (key: DatasetPart['key'], label: string, build: string, from: string): DatasetPart => ({
    key,
    label,
    build,
    from,
    current: compareVersions(build, live) >= 0,
  });
  const parts = [
    part('crafting', 'Crafting', craftingBuild, SOURCE_NAMES[input.craftingSource ?? ''] ?? 'the SC Wiki'),
    part('items', 'Items and ships', input.snapshotBuild, 'the SC Wiki'),
    part('mining', 'Mining', input.snapshotBuild, 'the SC Wiki'),
  ];
  return { live, liveKnown, parts, synced: parts.filter((p) => p.current).length };
}
