// Caches hold SETTLED VALUES across requests and in-flight promises
// only within one owner (one request, on the Worker).
//
// Why not cache the promise, as this file did until 2026-12-12: on
// Cloudflare Workers a promise can only settle in the request that
// created it. A request that ends while a load is still pending (one
// branch of a Promise.all rejected — a revoked connection token did
// exactly this) leaves a promise in the cache that can never settle,
// and every later request on that isolate that touches it fails with
// "This promise was created by a request that has since ended".
// Node never shows it, so no unit test of the tools does either.

/** The cross-request part: plain values, shareable per isolate. */
export class CatalogStore {
  readonly snapshots = new Map<string, unknown>();
  readonly latest = new Map<string, { value: unknown; expires: number }>();
  readonly market = new Map<string, { value: unknown; expires: number }>();
  readonly pu = new Map<string, { value: unknown; expires: number }>();
}

/** TTL cache for the few reads that can move under our feet: "latest
 * build per channel" and the daily-replaced market estimates. */
export class TtlCache<T> {
  private readonly pending = new Map<string, Promise<T>>();

  constructor(
    private readonly ttlMs: number,
    private readonly now: () => number = Date.now,
    private readonly settled: Map<string, { value: unknown; expires: number }> = new Map(),
  ) {}

  getOrLoad(key: string, load: () => Promise<T>): Promise<T> {
    const hit = this.settled.get(key);
    if (hit && hit.expires > this.now()) return Promise.resolve(hit.value as T);
    const flying = this.pending.get(key);
    if (flying) return flying;
    const value = load();
    this.pending.set(key, value);
    value.then(
      (v) => {
        this.settled.set(key, { value: v, expires: this.now() + this.ttlMs });
        this.pending.delete(key);
      },
      () => this.pending.delete(key),
    );
    return value;
  }
}

/** Forever-cache for snapshot reads. The version key must carry both the
 * game_version id AND crafting_meta.scmdb_version: `sync:crafting`
 * replaces the crafting tables in place on the latest build, so the id
 * alone is not immutable. */
export class SnapshotCache {
  private readonly pending = new Map<string, Promise<unknown>>();

  constructor(private readonly settled: Map<string, unknown> = new Map()) {}

  getOrLoad<T>(versionKey: string, name: string, load: () => Promise<T>): Promise<T> {
    const key = `${versionKey}::${name}`;
    if (this.settled.has(key)) return Promise.resolve(this.settled.get(key) as T);
    const flying = this.pending.get(key);
    if (flying) return flying as Promise<T>;
    const value = load();
    this.pending.set(key, value);
    value.then(
      (v) => {
        this.settled.set(key, v);
        this.pending.delete(key);
      },
      () => this.pending.delete(key),
    );
    return value;
  }
}
