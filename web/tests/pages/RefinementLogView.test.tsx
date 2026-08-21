import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { RefinementLogView } from '@/pages/RefinementLogView';
import { yieldMatches } from '@/lib/api/refinery';
import type { LocationRow, MaterialRow } from '@/types/crafting';

const QUANT = 'aaaaaaaa-0000-4000-8000-000000000001';
const AGRI = 'aaaaaaaa-0000-4000-8000-000000000002';

const lastFilters: { current: unknown } = { current: null };
vi.mock('@/lib/api/refinery', async (importOriginal) => {
  const mod = await importOriginal<typeof import('@/lib/api/refinery')>();
  return {
    ...mod,
    useRefineryLog: (f: unknown) => {
      lastFilters.current = f;
      return {
        isPending: false,
        data: {
          total: 1,
          orders: [
            {
              id: 1, user_id: 'u', location_uuid: 'loc', order_number: 7, status: 'processing',
              captured_at: '2026-08-20T10:00:00Z', eta: null, updated_at: '2026-08-20T10:00:00Z',
              yields: [
                { order_id: 1, material_uuid: QUANT, quality: 700, yield_cscu: 100, done_cscu: 0, position: 1 },
                { order_id: 1, material_uuid: AGRI, quality: 400, yield_cscu: 200, done_cscu: 0, position: 2 },
              ],
            },
          ],
        },
      };
    },
  };
});

const noFlags = {
  has_ship_mineables: false, has_ground_vehicle_mineables: false, has_harvestables: false,
  has_fps_mineables: false, density_g_per_cc: null, instability: null, resistance: null,
  volatility: null, volatility_health_decay: null, signature: null,
};
const mat = (uuid: string, name: string): MaterialRow => ({
  uuid, name, kind: 'refined', unit: 'scu', tier: null, category: 'Metal',
  refines_to_uuid: null, ...noFlags, image_url: null,
});
const MATS = [mat(QUANT, 'Quantainium (Metal)'), mat(AGRI, 'Agricium (Metal)')];
const materialsByUuid = new Map(MATS.map((m) => [m.uuid, m]));
const locationsByUuid = new Map<string, LocationRow>();

describe('yieldMatches', () => {
  it('is open with no filter and narrows by material any-of and quality bounds', () => {
    const y = { material_uuid: QUANT, quality: 700 };
    expect(yieldMatches(y, { materials: [], qMin: null, qMax: null })).toBe(true);
    expect(yieldMatches(y, { materials: [AGRI], qMin: null, qMax: null })).toBe(false);
    expect(yieldMatches(y, { materials: [AGRI, QUANT], qMin: null, qMax: null })).toBe(true);
    expect(yieldMatches(y, { materials: [], qMin: 700, qMax: 700 })).toBe(true);
    expect(yieldMatches(y, { materials: [], qMin: 701, qMax: null })).toBe(false);
    expect(yieldMatches(y, { materials: [QUANT], qMin: null, qMax: 699 })).toBe(false);
  });
});

describe('RefinementLogView', () => {
  const setup = () =>
    render(
      <RefinementLogView
        locationsByUuid={locationsByUuid}
        materialsByUuid={materialsByUuid}
        materialOptions={MATS}
      />,
    );
  const rowOf = (name: string) => screen.getByText(name).closest('li')!;

  it('renders every yield plainly when nothing narrows the log', () => {
    setup();
    expect(rowOf('Quantainium').className).not.toMatch(/Dim/);
    expect(rowOf('Agricium').className).not.toMatch(/Dim/);
    expect(screen.queryByText('clear ✕')).toBeNull();
  });

  it('picks a material through the autocomplete into a chip and subdues the siblings', () => {
    setup();
    const picker = screen.getByPlaceholderText('+ material…');
    fireEvent.change(picker, { target: { value: 'quant' } });
    fireEvent.click(screen.getByRole('button', { name: 'Quantainium' }));
    // chip + server filter carry the pick
    expect(screen.getByTitle('remove from filter')).toHaveTextContent('Quantainium ✕');
    expect((lastFilters.current as { materials: string[] }).materials).toEqual([QUANT]);
    expect(rowOf('Agricium').className).toMatch(/Dim/);
    expect(rowOf('Quantainium').className).not.toMatch(/Dim/);
    // clear ✕ resets everything
    fireEvent.click(screen.getByText('clear ✕'));
    expect(screen.queryByTitle('remove from filter')).toBeNull();
    expect(rowOf('Agricium').className).not.toMatch(/Dim/);
  });

  it('quality bounds reach the query and subdue out-of-range yields', () => {
    setup();
    fireEvent.change(screen.getByPlaceholderText('min'), { target: { value: '500' } });
    const f = lastFilters.current as { qMin: number | null; qMax: number | null };
    expect(f.qMin).toBe(500);
    expect(f.qMax).toBeNull();
    expect(rowOf('Agricium').className).toMatch(/Dim/); // q400
    expect(rowOf('Quantainium').className).not.toMatch(/Dim/); // q700
  });
});
