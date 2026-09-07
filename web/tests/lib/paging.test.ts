import { fetchAllPages } from '@/lib/api/paging';

const source = (total: number) => {
  const calls: number[] = [];
  const page = (from: number, to: number) => {
    calls.push(from);
    const rows: number[] = [];
    for (let i = from; i <= Math.min(to, total - 1); i++) rows.push(i);
    return Promise.resolve({ data: rows, error: null });
  };
  return { page, calls };
};

it('assembles pages in order across parallel batches (the 6.5k modifiers case)', async () => {
  const { page } = source(6518);
  const rows = await fetchAllPages(page);
  expect(rows).toHaveLength(6518);
  expect(rows[0]).toBe(0);
  expect(rows[6517]).toBe(6517);
  expect(rows).toEqual([...rows].sort((a, b) => a - b));
});

it('a short first page costs exactly one request; exact multiples of 1000 terminate', async () => {
  const small = source(120);
  expect(await fetchAllPages(small.page)).toHaveLength(120);
  expect(small.calls).toEqual([0]);
  expect(await fetchAllPages(source(2000).page)).toHaveLength(2000);
  expect(await fetchAllPages(source(0).page)).toHaveLength(0);
});

it('propagates page errors', async () => {
  await expect(
    fetchAllPages(() => Promise.resolve({ data: null, error: { message: 'boom' } })),
  ).rejects.toThrow('boom');
});
