/** 043: the transit start payload and the whole-box rule */
import { describe, expect, it } from 'vitest';
import { wholeBoxTake } from '@/lib/freeOf';
import { startTransitPayload } from '@/lib/logistics';
import type { HoldingRow } from '@/types/materials';

const holding = (id: number, quantity: number): HoldingRow => ({
  id, user_id: 'u', material_uuid: 'gold', item_uuid: null, location_uuid: 'lorville',
  quality: 864, quantity, unit: 'scu', recorded_build: '4.8', updated_at: '',
});
const ones = [{ capacity: 1, fill: 1, count: 3 }];

describe('wholeBoxTake', () => {
  it('a typed 3 on three 1 SCU boxes is by box; 2.5 is by quantity', () => {
    expect(wholeBoxTake(ones, 3)).toEqual([{ capacity: 1, fill: 1, count: 3 }]);
    expect(wholeBoxTake(ones, 1)).toEqual([{ capacity: 1, fill: 1, count: 1 }]);
    expect(wholeBoxTake(ones, 2.5)).toBeNull();
  });

  it('a partial counts at its fill, and nothing is never by box', () => {
    const boxes = [{ capacity: 4, fill: 4, count: 1 }, { capacity: 1, fill: 0.6, count: 1 }];
    expect(wholeBoxTake(boxes, 0.6)).toEqual([{ capacity: 1, fill: 0.6, count: 1 }]);
    expect(wholeBoxTake(boxes, 4.6)).toEqual(boxes);
    expect(wholeBoxTake(boxes, 0)).toBeNull();
    expect(wholeBoxTake(boxes, 9)).toBeNull();
  });
});

describe('startTransitPayload', () => {
  it('names the holdings and carries boxes only for by-box picks', () => {
    const p = startTransitPayload(
      { means: 'ship', carrier: 'Hull C', originUuid: 'lorville', destinationUuid: 'mic-l5' },
      [
        { holding: holding(7, 5.202), take: 4.202, boxes: [{ capacity: 4, fill: 4, count: 1 }, { capacity: 1, fill: 0.202, count: 1 }] },
        { holding: holding(8, 3), take: 2.5 },
      ],
    );
    expect(p).toEqual({
      p_head: { means: 'ship', carrier: 'Hull C', origin_uuid: 'lorville', destination_uuid: 'mic-l5' },
      p_cargo: [
        { holding_id: 7, quantity: 4.202, boxes: [{ capacity: 4, fill: 4, count: 1 }, { capacity: 1, fill: 0.202, count: 1 }] },
        { holding_id: 8, quantity: 2.5 },
      ],
    });
  });
});
