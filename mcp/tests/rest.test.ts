import { describe, expect, it } from 'vitest';
import { inChunks, inList, makeRest, PAGE, RestError } from '../src/rest.ts';

const env = { supabaseUrl: 'https://db.example', anonKey: 'anon-key' };

function jsonResponse(rows: unknown[]): Response {
  return new Response(JSON.stringify(rows), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

describe('makeRest', () => {
  it('sends auth headers and query params', async () => {
    let seen: { url: string; headers: Headers } | null = null;
    const rest = makeRest(env, (async (input: string | URL | Request, init?: RequestInit) => {
      seen = { url: String(input), headers: new Headers(init?.headers) };
      return jsonResponse([{ id: 1 }]);
    }) as typeof fetch);
    const rows = await rest.rows('game_versions', { select: 'id', order: 'id.desc' });
    expect(rows).toEqual([{ id: 1 }]);
    expect(seen!.url).toBe('https://db.example/rest/v1/game_versions?select=id&order=id.desc');
    expect(seen!.headers.get('apikey')).toBe('anon-key');
    expect(seen!.headers.get('authorization')).toBe('Bearer anon-key');
  });

  it('pages past the 1000-row cap and stops on a short page', async () => {
    const ranges: string[] = [];
    const rest = makeRest(env, (async (_url: string | URL | Request, init?: RequestInit) => {
      const range = new Headers(init?.headers).get('range')!;
      ranges.push(range);
      const from = Number(range.split('-')[0]);
      const size = from === 0 ? PAGE : 7;
      return jsonResponse(Array.from({ length: size }, (_, i) => ({ n: from + i })));
    }) as typeof fetch);
    const rows = await rest.all<{ n: number }>('materials', {
      select: 'n',
      order: 'n.asc',
    });
    expect(rows).toHaveLength(PAGE + 7);
    expect(rows[PAGE].n).toBe(PAGE);
    expect(ranges).toEqual(['0-999', '1000-1999']);
  });

  it('refuses a paged read without a deterministic order', async () => {
    const rest = makeRest(env, (async () => jsonResponse([])) as typeof fetch);
    await expect(rest.all('materials', { select: 'uuid' })).rejects.toThrow(
      /without deterministic order/,
    );
  });

  it('throws RestError with the status; what the database said stays out of the message', async () => {
    const rest = makeRest(env, (async () =>
      new Response('permission denied ' + 'x'.repeat(500), { status: 403 })) as typeof fetch);
    const err = await rest.rows('secrets', { select: '*' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RestError);
    expect((err as RestError).status).toBe(403);
    expect((err as RestError).message).toBe('secrets: HTTP 403');
    // kept for the server's log only (guard.ts), and bounded
    expect((err as RestError).detail).toMatch(/^permission denied/);
    expect((err as RestError).detail).toHaveLength(300);
  });
});

describe('in filters', () => {
  it('chunks long lists', () => {
    const chunks = inChunks([...Array(205).keys()], 100);
    expect(chunks.map((c) => c.length)).toEqual([100, 100, 5]);
  });

  it('formats in.() lists quoted', () => {
    expect(inList(['a', 'b'])).toBe('in.("a","b")');
  });
});
