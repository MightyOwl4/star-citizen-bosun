import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchAllBlueprints } from '../src/fetch.ts';

/**
 * A list page the source answers with nothing (2026-12-30: the wiki
 * gave `null` for /blueprints?page=N mid-deploy and the scheduled sync
 * died in the schema check). It is retried, and then failed in words.
 */

const page = (n: number, last: number) => ({
  data: [],
  meta: { current_page: n, last_page: last, total: 0 },
});

function answer(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('a list page that comes back empty', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('is asked for again, and the pull goes on', async () => {
    const calls: string[] = [];
    const replies = [answer(null), answer({}, 404), answer(page(1, 1))];
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(url);
      return replies.shift()!;
    });
    const pull = fetchAllBlueprints('https://source.test/api').catch((e: Error) => e);
    await vi.runAllTimersAsync();
    const outcome = await pull;
    // three requests for the one page; it then fails on "zero blueprints",
    // the pull's own complaint — not a schema error on null
    expect(calls).toHaveLength(3);
    expect((outcome as Error).message).toBe('source returned zero blueprints');
  });

  it('fails in words when it stays empty', async () => {
    let calls = 0;
    vi.stubGlobal('fetch', async () => {
      calls += 1;
      return answer(null);
    });
    const pull = fetchAllBlueprints('https://source.test/api').catch((e: Error) => e);
    await vi.runAllTimersAsync();
    const outcome = (await pull) as Error;
    expect(calls).toBe(4); // the first try and three retries
    expect(outcome.message).toContain('source answered nothing for');
    expect(outcome.message).toContain('/blueprints?page=1');
    expect(outcome.name).not.toBe('ZodError');
  });
});
