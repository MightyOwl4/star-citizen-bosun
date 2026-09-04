/**
 * Hosted Supabase caps every PostgREST response at its max-rows setting
 * (1000 by default) regardless of the requested range — a single
 * .range(0, 9999) silently truncates the catalog. Bulk reads page in
 * PAGE-sized chunks; after a full first page the rest fetch in
 * PARALLEL batches (the big versioned tables ran 5–7 sequential
 * round-trips before — the crafting library's pop-in). Safe because
 * callers MUST give the query a deterministic order (unique column or
 * PK) and the versioned snapshots are immutable, so page boundaries
 * never skip or duplicate rows.
 */
const PAGE = 1000;
const BATCH = 4;

type Page<T> = (
  from: number,
  to: number,
) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

async function onePage<T>(page: Page<T>, from: number): Promise<T[]> {
  const { data, error } = await page(from, from + PAGE - 1);
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function fetchAllPages<T>(page: Page<T>): Promise<T[]> {
  const first = await onePage(page, 0);
  if (first.length < PAGE) return first;
  const chunks: T[][] = [first];
  for (let from = PAGE; ; from += PAGE * BATCH) {
    const batch = await Promise.all(
      Array.from({ length: BATCH }, (_, i) => onePage(page, from + i * PAGE)),
    );
    for (const rows of batch) {
      chunks.push(rows);
      if (rows.length < PAGE) return chunks.flat();
    }
  }
}
