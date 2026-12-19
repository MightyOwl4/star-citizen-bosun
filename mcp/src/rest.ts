import type { CatalogEnv } from './env.ts';

/** PostgREST page size cap on hosted Supabase: every response is
 * truncated at 1000 rows, so any unbounded read must page. */
export const PAGE = 1000;

/** A failed catalog read. The message names the table and the status and
 * nothing else; what the database answered is in `detail`, which is for
 * the server's log only and never for a client (guard.ts). */
export class RestError extends Error {
  constructor(
    table: string,
    readonly status: number,
    readonly detail: string,
  ) {
    super(`${table}: HTTP ${status}`);
    this.name = 'RestError';
  }
}

export interface Rest {
  /** One request. `params` are PostgREST query params (select, filters, order, limit). */
  rows<T>(
    table: string,
    params: Record<string, string>,
    range?: { from: number; to: number },
  ): Promise<T[]>;
  /** Every row, paged past the 1000-row cap. `params.order` is mandatory:
   * paging without a deterministic order returns garbage. */
  all<T>(table: string, params: Record<string, string>): Promise<T[]>;
}

export function makeRest(env: CatalogEnv, fetchFn: typeof fetch = fetch): Rest {
  const rows = async <T>(
    table: string,
    params: Record<string, string>,
    range?: { from: number; to: number },
  ): Promise<T[]> => {
    const qs = new URLSearchParams(params).toString();
    const url = `${env.supabaseUrl}/rest/v1/${table}?${qs}`;
    const headers: Record<string, string> = {
      apikey: env.anonKey,
      authorization: `Bearer ${env.anonKey}`,
      accept: 'application/json',
    };
    if (range) {
      headers['range-unit'] = 'items';
      headers.range = `${range.from}-${range.to}`;
    }
    const res = await fetchFn(url, { headers });
    if (!res.ok) {
      const body = (await res.text()).slice(0, 300);
      throw new RestError(table, res.status, body);
    }
    return (await res.json()) as T[];
  };

  const all = async <T>(
    table: string,
    params: Record<string, string>,
  ): Promise<T[]> => {
    if (!params.order) {
      throw new Error(`${table}: paged read without deterministic order`);
    }
    const chunks: T[][] = [];
    for (let from = 0; ; from += PAGE) {
      const page = await rows<T>(table, params, { from, to: from + PAGE - 1 });
      chunks.push(page);
      if (page.length < PAGE) return chunks.flat();
    }
  };

  return { rows, all };
}

/** Split a uuid list for `in.(...)` filters so URLs stay short. */
export function inChunks<T>(values: readonly T[], size = 100): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < values.length; i += size) {
    out.push(values.slice(i, i + size));
  }
  return out;
}

/** PostgREST `in.(...)` filter value. */
export function inList(values: readonly string[]): string {
  return `in.(${values.map((v) => `"${v}"`).join(',')})`;
}
