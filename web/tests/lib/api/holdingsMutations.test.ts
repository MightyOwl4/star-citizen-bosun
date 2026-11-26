import { QueryClient } from '@tanstack/react-query';
import { holdingsChanged } from '@/lib/api/holdingsMutations';
import { queryKeys } from '@/lib/query';

vi.mock('@/lib/supabase/client', () => ({ supabase: {} }));

it('holdingsChanged refreshes the holdings, the history AND the slot mixes', () => {
  // move_holding re-keys a crafted unit's slot qualities under a new
  // holding id (00050): an equip that left the mix cached showed the
  // ship page a flat-average stat for the moved laser (2026-11-26)
  const qc = new QueryClient();
  const spy = vi.spyOn(qc, 'invalidateQueries').mockResolvedValue();
  holdingsChanged(qc, 'u1');
  const keys = spy.mock.calls.map((c) => c[0]?.queryKey);
  expect(keys).toEqual([
    queryKeys.materials.holdings('u1'),
    queryKeys.history('u1'),
    queryKeys.stash.slotQualities('u1'),
  ]);
});
