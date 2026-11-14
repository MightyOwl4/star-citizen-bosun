import { groupBoxes, setHoldingBoxes } from '@/lib/api/boxes';
import type { HoldingBoxRow } from '@/types/materials';

const rpc = vi.hoisted(() => ({
  calls: [] as Array<{ fn: string; args: unknown; headers: Record<string, string> }>,
  result: { data: 13.444 as unknown, error: null as { message: string } | null },
}));

// the postgrest builder's surface the hook touches: setHeader + thenable
vi.mock('@/lib/supabase/client', () => ({
  supabase: {
    rpc: (fn: string, args: unknown) => {
      const call = { fn, args, headers: {} as Record<string, string> };
      rpc.calls.push(call);
      const b = {
        setHeader(name: string, value: string) {
          call.headers[name] = value;
          return b;
        },
        then(resolve: (v: unknown) => void) {
          resolve(rpc.result);
        },
      };
      return b;
    },
  },
}));

beforeEach(() => {
  rpc.calls.length = 0;
  rpc.result = { data: 13.444, error: null };
});

it('setHoldingBoxes sends milli-SCU fills under the edited channel and returns the new total', async () => {
  const total = await setHoldingBoxes(7, [
    { capacity: 4, fill: 4, count: 3 },
    { capacity: 1, fill: 0.72249, count: 2 },
  ]);
  expect(total).toBe(13.444);
  expect(rpc.calls).toHaveLength(1);
  expect(rpc.calls[0].fn).toBe('set_holding_boxes');
  expect(rpc.calls[0].args).toEqual({
    p_holding_id: 7,
    p_boxes: [
      { capacity: 4, fill: 4, count: 3 },
      { capacity: 1, fill: 0.722, count: 2 },
    ],
  });
  expect(rpc.calls[0].headers).toEqual({ 'x-bosun-channel': 'edited' });
});

it('an empty list is sent as-is (back to unboxed) and server errors surface', async () => {
  await setHoldingBoxes(7, []);
  expect(rpc.calls[0].args).toEqual({ p_holding_id: 7, p_boxes: [] });

  rpc.result = { data: null, error: { message: 'set_holding_boxes: 5 SCU is not a box size' } };
  await expect(setHoldingBoxes(7, [{ capacity: 5, fill: 1, count: 1 }])).rejects.toThrow('not a box size');
});

it('groupBoxes keys rows by holding, keeping their order', () => {
  const row = (id: number, holding_id: number): HoldingBoxRow => ({
    id, holding_id, capacity_scu: 4, fill_scu: 4, count: 1, source: 'scan', written_at: '2026-11-12T00:00:00Z',
  });
  const m = groupBoxes([row(1, 7), row(2, 9), row(3, 7)]);
  expect([...m.keys()]).toEqual([7, 9]);
  expect(m.get(7)?.map((r) => r.id)).toEqual([1, 3]);
  expect(m.get(9)?.map((r) => r.id)).toEqual([2]);
});
