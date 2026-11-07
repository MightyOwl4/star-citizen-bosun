// A minimal PostgREST stand-in: enough of the dialect (eq/in filters,
// order, limit, Range header) to serve fixture rows to the real client.
type Row = Record<string, unknown>;
export type Dataset = Record<string, Row[]>;

function compare(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return -1;
  if (b === null || b === undefined) return 1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a) < String(b) ? -1 : 1;
}

export function fixtureFetch(dataset: Dataset): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    const table = url.pathname.replace(/^.*\/rest\/v1\//, '');
    const rows = dataset[table];
    if (!rows) {
      return new Response(JSON.stringify({ message: `unknown table ${table}` }), { status: 404 });
    }
    let out = [...rows];
    for (const [key, value] of url.searchParams.entries()) {
      if (key === 'select' || key === 'order' || key === 'limit') continue;
      if (value.startsWith('eq.')) {
        const want = value.slice(3);
        out = out.filter((r) => String(r[key]) === want);
      } else if (value.startsWith('in.(')) {
        const list = value
          .slice(4, -1)
          .split(',')
          .map((v) => v.replace(/^"|"$/g, ''));
        out = out.filter((r) => list.includes(String(r[key])));
      } else {
        throw new Error(`fixtureFetch: unsupported filter ${key}=${value}`);
      }
    }
    const order = url.searchParams.get('order');
    if (order) {
      const keys = order.split(',').map((part) => {
        const [col, dir] = part.split('.');
        return { col, desc: dir === 'desc' };
      });
      out.sort((a, b) => {
        for (const k of keys) {
          const c = compare(a[k.col], b[k.col]) * (k.desc ? -1 : 1);
          if (c !== 0) return c;
        }
        return 0;
      });
    }
    const limit = url.searchParams.get('limit');
    if (limit) out = out.slice(0, Number(limit));
    const headers = new Headers(init?.headers);
    const range = headers.get('range');
    if (range) {
      const [from, to] = range.split('-').map(Number);
      out = out.slice(from, to + 1);
    }
    return new Response(JSON.stringify(out), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
}
