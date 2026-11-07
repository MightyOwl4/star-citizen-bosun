/** TTL cache for the few reads that can move under our feet: "latest
 * build per channel" and the daily-replaced market estimates. */
export class TtlCache<T> {
  private readonly map = new Map<string, { value: Promise<T>; expires: number }>();

  constructor(
    private readonly ttlMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  getOrLoad(key: string, load: () => Promise<T>): Promise<T> {
    const hit = this.map.get(key);
    if (hit && hit.expires > this.now()) return hit.value;
    const value = load();
    this.map.set(key, { value, expires: this.now() + this.ttlMs });
    value.catch(() => this.map.delete(key));
    return value;
  }
}

/** Forever-cache for snapshot reads. The version key must carry both the
 * game_version id AND crafting_meta.scmdb_version: `sync:crafting`
 * replaces the crafting tables in place on the latest build, so the id
 * alone is not immutable. */
export class SnapshotCache {
  private readonly map = new Map<string, Promise<unknown>>();

  getOrLoad<T>(versionKey: string, name: string, load: () => Promise<T>): Promise<T> {
    const key = `${versionKey}::${name}`;
    const hit = this.map.get(key);
    if (hit) return hit as Promise<T>;
    const value = load();
    this.map.set(key, value);
    value.catch(() => this.map.delete(key));
    return value;
  }
}
