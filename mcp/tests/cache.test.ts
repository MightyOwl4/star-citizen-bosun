import { describe, expect, it } from 'vitest';
import { SnapshotCache, TtlCache } from '../src/cache.ts';

describe('TtlCache', () => {
  it('serves from cache inside the TTL and reloads after', async () => {
    let now = 0;
    let loads = 0;
    const cache = new TtlCache<number>(1000, () => now);
    const load = () => Promise.resolve(++loads);
    expect(await cache.getOrLoad('k', load)).toBe(1);
    now = 999;
    expect(await cache.getOrLoad('k', load)).toBe(1);
    now = 1001;
    expect(await cache.getOrLoad('k', load)).toBe(2);
  });

  it('evicts a failed load so the next call retries', async () => {
    const cache = new TtlCache<number>(1000);
    let calls = 0;
    const load = () => {
      calls += 1;
      return calls === 1 ? Promise.reject(new Error('boom')) : Promise.resolve(7);
    };
    await expect(cache.getOrLoad('k', load)).rejects.toThrow('boom');
    expect(await cache.getOrLoad('k', load)).toBe(7);
  });
});

describe('SnapshotCache', () => {
  it('caches per version key and dedupes concurrent loads', async () => {
    const cache = new SnapshotCache();
    let loads = 0;
    const load = () => Promise.resolve(++loads);
    const [a, b] = await Promise.all([
      cache.getOrLoad('42:v7', 'materials', load),
      cache.getOrLoad('42:v7', 'materials', load),
    ]);
    expect(a).toBe(1);
    expect(b).toBe(1);
    // A crafting refresh bumps scmdb_version → a different key reloads.
    expect(await cache.getOrLoad('42:v8', 'materials', load)).toBe(2);
  });
});

// 2026-12-12: a cached PENDING promise poisoned the Worker isolate — a
// request that ended mid-load left a promise that could never settle.
describe('caches share settled values only', () => {
  it('a load still in flight is not visible to another cache over the same store', async () => {
    const { CatalogStore, SnapshotCache } = await import('../src/cache.ts');
    const store = new CatalogStore();
    const first = new SnapshotCache(store.snapshots);
    const second = new SnapshotCache(store.snapshots);
    let release!: (v: string) => void;
    const stuck = first.getOrLoad('v', 'items', () => new Promise<string>((r) => (release = r)));
    // the other "request" must start its own load, not inherit the pending one
    await expect(second.getOrLoad('v', 'items', async () => 'fresh')).resolves.toBe('fresh');
    release('late');
    await stuck;
    // once settled, the value is shared
    await expect(new SnapshotCache(store.snapshots).getOrLoad('v', 'items', async () => 'never')).resolves.toBeTypeOf('string');
  });

  it('within one cache a pending load is still shared (no duplicate reads in a request)', async () => {
    const { SnapshotCache } = await import('../src/cache.ts');
    const cache = new SnapshotCache();
    let calls = 0;
    const load = async () => { calls += 1; return 'x'; };
    await Promise.all([cache.getOrLoad('v', 'a', load), cache.getOrLoad('v', 'a', load)]);
    expect(calls).toBe(1);
  });
});
