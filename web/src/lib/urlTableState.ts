/**
 * URL-backed table state (filters + page) shared by the big library
 * tables (Crafting, Stash): every filter and the page number live in
 * the search params, so refresh, share, and Back-from-detail all
 * restore the view. Filter edits replace history (no entry per
 * keystroke) and reset to page 1; page moves push.
 */
import { useSearchParams } from 'react-router';

// rendering a whole library (1000+ rows × 10 cells) lags the page
export const PAGE_SIZE = 50;

export function useUrlTableState(facetKeys: string[]) {
  const [searchParams, setSearchParams] = useSearchParams();
  const nameFilter = searchParams.get('q') ?? '';
  const facetValues = Object.fromEntries(
    facetKeys.map((k) => [k, searchParams.get(k) ?? '']),
  );

  const update = (mutate: (p: URLSearchParams) => void, replace: boolean) => {
    const p = new URLSearchParams(searchParams);
    mutate(p);
    setSearchParams(p, { replace });
  };
  const setFilter = (key: string) => (v: string) =>
    update((p) => {
      if (v) p.set(key, v);
      else p.delete(key);
      p.delete('page');
    }, true);
  const setPage = (n: number) =>
    update((p) => {
      if (n <= 1) p.delete('page');
      else p.set('page', String(n));
    }, false);
  const toggleParam = (key: string) => () =>
    update((p) => {
      if (p.get(key) === '1') p.delete(key);
      else p.set(key, '1');
      p.delete('page');
    }, true);
  /** several params in one history entry (053: the advanced form moves
   * a value between params); '' or null deletes */
  const patch = (changes: Record<string, string | null>) =>
    update((p) => {
      for (const [key, v] of Object.entries(changes)) {
        if (v) p.set(key, v);
        else p.delete(key);
      }
      p.delete('page');
    }, true);
  /** `keep`: params that are view state, not filters (an open form) */
  const clearAll = (keep: string[] = []) => {
    const p = new URLSearchParams();
    for (const k of keep) {
      const v = searchParams.get(k);
      if (v !== null) p.set(k, v);
    }
    setSearchParams(p, { replace: true });
  };
  const flag = (key: string) => searchParams.get(key) === '1';
  /** clamp the URL page into the visible row count */
  const pageFor = (visibleCount: number) => {
    const pageCount = Math.max(1, Math.ceil(visibleCount / PAGE_SIZE));
    const page = Math.min(Math.max(1, Number(searchParams.get('page')) || 1), pageCount);
    return { page, pageCount };
  };

  return {
    searchParams,
    nameFilter,
    facetValues,
    setFilter,
    setPage,
    toggleParam,
    patch,
    clearAll,
    flag,
    pageFor,
  };
}
