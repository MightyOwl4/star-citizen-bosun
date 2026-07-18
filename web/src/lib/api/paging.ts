/**
 * Hosted Supabase caps every PostgREST response at its max-rows setting
 * (1000 by default) regardless of the requested range — a single
 * .range(0, 9999) silently truncates the catalog. Bulk reads page in
 * PAGE-sized chunks until a short page arrives. Callers MUST give the
 * query a deterministic order (unique column or PK) so page boundaries
 * never skip or duplicate rows.
 */
const PAGE = 1000;

export async function fetchAllPages<T>(
  page: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    all.push(...rows);
    if (rows.length < PAGE) return all;
  }
}
