/** 043: the sell payload carries boxes only for by-box lines */
import { describe, expect, it } from 'vitest';
import { recordSellPayload } from '@/lib/trade';
import type { HoldingRow } from '@/types/materials';

const holding = (id: number, quantity: number): HoldingRow => ({
  id, user_id: 'u', material_uuid: 'gold', item_uuid: null, location_uuid: 'lorville',
  quality: 864, quantity, unit: 'scu', recorded_build: '4.8', updated_at: '',
});

describe('recordSellPayload', () => {
  it('names the holdings, prices per unit, boxes where picked', () => {
    const p = recordSellPayload(
      { facility: 'uex', peerHandle: 'buyer', locationUuid: 'lorville', recordedBuild: '4.8' },
      [
        { holding: holding(7, 2.202), take: 1, unitPrice: 1234, boxes: [{ capacity: 1, fill: 1, count: 1 }] },
        { holding: holding(8, 3), take: 2.5, unitPrice: 10 },
      ],
    );
    expect(p).toEqual({
      p_head: { facility: 'uex', peer_handle: 'buyer', location_uuid: 'lorville', recorded_build: '4.8' },
      p_lines: [
        { holding_id: 7, quantity: 1, unit_price: 1234, boxes: [{ capacity: 1, fill: 1, count: 1 }] },
        { holding_id: 8, quantity: 2.5, unit_price: 10 },
      ],
    });
  });
});
