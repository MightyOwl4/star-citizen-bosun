import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

// the per-holding editor (030) mutates through these — no client here
vi.mock('@/lib/api/materials', () => ({
  useSetHolding: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteHolding: () => ({ mutate: vi.fn(), isPending: false }),
}));
import { CommoditiesView } from '@/pages/CommoditiesView';
import { LOCATION_CELL_CAP, type CommodityStockRow } from '@/lib/commodities';
import type { LocationRow, MaterialRow } from '@/types/crafting';

const noFlags = {
  has_ship_mineables: false,
  has_ground_vehicle_mineables: false,
  has_harvestables: false,
  has_fps_mineables: false,
  density_g_per_cc: null,
  instability: null,
  resistance: null,
  volatility: null,
  volatility_health_decay: null,
  signature: null,
};

const mat = (uuid: string, name: string): MaterialRow => ({
  uuid, name, kind: 'raw_resource', unit: 'scu', tier: null, category: 'Organic',
  refines_to_uuid: null, ...noFlags, image_url: null,
});

const loc = (uuid: string, name: string): LocationRow =>
  ({ uuid, name, classification: 'Station', system: 'Stanton', parent_name: null, has_storage: true }) as LocationRow;

const LOCATIONS = new Map(
  Array.from({ length: 8 }, (_, i) => loc(`loc-${i}`, `Station ${i}`)).map((l) => [l.uuid, l]),
);

const cells = (n: number) =>
  // qty desc, matching the aggregation's contract
  Array.from({ length: n }, (_, i) => ({ locationUuid: `loc-${i}`, quantity: n - i }));

const row = (uuid: string, name: string, n: number, unit: 'scu' | 'count' = 'scu'): CommodityStockRow => ({
  material: mat(uuid, name),
  unit,
  entries: cells(n).map((c, i) => ({ holdingId: i + 1, locationUuid: c.locationUuid, quality: null, quantity: c.quantity })),
  scope: 'all',
  perLocation: cells(n),
  total: (n * (n + 1)) / 2,
});

describe('CommoditiesView', () => {
  it('renders location cells busiest-first with no tail under the cap', () => {
    render(
      <CommoditiesView rows={[row('m-1', 'Ranta Dung (Organic)', 2)]} locationsByUuid={LOCATIONS} />,
    );
    expect(screen.getByText('Ranta Dung')).toBeInTheDocument();
    const zero = screen.getByText('Station 0');
    const one = screen.getByText('Station 1');
    // loc-0 holds 2, loc-1 holds 1 — busiest first in DOM order
    expect(zero.compareDocumentPosition(one) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText(/other location/)).toBeNull();
  });

  it('folds past-cap locations into the tail', () => {
    render(
      <CommoditiesView rows={[row('m-1', 'WiDoW (Vice)', 8)]} locationsByUuid={LOCATIONS} />,
    );
    // 8 locations, cap 5 → cells 6..8 hold 3+2+1 = 6 SCU
    expect(screen.getByText('and 6 SCU at 3 other locations')).toBeInTheDocument();
    expect(screen.queryByText(`Station ${LOCATION_CELL_CAP}`)).toBeNull();
  });

  it('piece-counted goods say pcs in the tail, total, and dialog', () => {
    render(
      <CommoditiesView rows={[row('m-1', 'Ranta Dung (Organic)', 6, 'count')]} locationsByUuid={LOCATIONS} />,
    );
    expect(screen.getByText('and 1 pcs at 1 other location')).toBeInTheDocument();
    fireEvent.click(screen.getByTitle('stock per location'));
    expect(screen.getByRole('dialog')).toHaveTextContent('21 pcs');
  });

  it('empty rows show a muted total and a disabled pin', () => {
    render(
      <CommoditiesView
        rows={[{ material: mat('m-1', 'Argon (Gas)'), unit: 'scu', scope: 'all', perLocation: [], total: 0, entries: [] }]}
        locationsByUuid={LOCATIONS}
      />,
    );
    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.getByTitle('stock per location')).toBeDisabled();
  });

  it('the pin opens the full per-location list with a total line', () => {
    render(
      <CommoditiesView rows={[row('m-1', 'Ranta Dung (Organic)', 7)]} locationsByUuid={LOCATIONS} />,
    );
    fireEvent.click(screen.getByTitle('stock per location'));
    const dialog = screen.getByRole('dialog');
    // all 7 locations listed, including the ones the row folded away
    expect(dialog).toHaveTextContent('Station 6');
    expect(dialog).toHaveTextContent('28 SCU'); // 7+6+…+1
  });
});
