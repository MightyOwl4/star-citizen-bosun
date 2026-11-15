import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { LogisticsView } from '@/pages/LogisticsView';
import type { LocationRow, MaterialRow } from '@/types/crafting';

const MAT = 'aaaaaaaa-0000-4000-8000-000000000001';
const ORIGIN = 'cccccccc-0000-4000-8000-000000000001';
const DEST = 'cccccccc-0000-4000-8000-000000000002';

// Table-aware supabase mock: any chain resolves to that table's rows.
vi.mock('@/lib/supabase/client', () => {
  const data: Record<string, unknown[]> = {
    transits: [
      {
        id: 1, user_id: 'u', means: 'ship', carrier: 'Fat Bird',
        origin_uuid: 'cccccccc-0000-4000-8000-000000000001',
        destination_uuid: 'cccccccc-0000-4000-8000-000000000002',
        status: 'in_transit', started_at: '2026-07-19T10:00:00Z', ended_at: null,
      },
      {
        id: 2, user_id: 'u', means: 'personal', carrier: '',
        origin_uuid: 'cccccccc-0000-4000-8000-000000000001',
        destination_uuid: 'cccccccc-0000-4000-8000-000000000002',
        status: 'lost', started_at: '2026-07-18T10:00:00Z',
        ended_at: '2026-07-18T12:00:00Z',
      },
    ],
    transit_cargo: [
      {
        id: 11, transit_id: 1,
        material_uuid: 'aaaaaaaa-0000-4000-8000-000000000001',
        item_uuid: null, quality: 681, quantity: 0.722, unit: 'scu',
        recorded_build: '4.9.0',
      },
    ],
    // 043: the cargo line carries its box
    transit_cargo_boxes: [{ id: 1, cargo_id: 11, capacity_scu: 1, fill_scu: 0.722, count: 1 }],
  };
  const chain = (table: string) => {
    const p: Record<string, unknown> = {};
    const self = () => p;
    for (const m of ['select', 'eq', 'in', 'order', 'range', 'update', 'insert', 'delete']) p[m] = self;
    p.then = (resolve: (v: unknown) => void) =>
      resolve({ data: data[table] ?? [], error: null });
    return p;
  };
  return { supabase: { from: chain } };
});

const noFlags = {
  has_ship_mineables: false, has_ground_vehicle_mineables: false,
  has_harvestables: false, has_fps_mineables: false,
  density_g_per_cc: null, instability: null, resistance: null,
  volatility: null, volatility_health_decay: null, signature: null,
};

const material: MaterialRow = {
  uuid: MAT, name: 'Stileron (Metal)', kind: 'refined', unit: 'scu',
  tier: null, category: 'Metal', refines_to_uuid: null, ...noFlags,
  image_url: null,
};

const loc = (uuid: string, name: string): LocationRow =>
  ({ uuid, name, classification: 'station', parent_name: null, has_storage: true }) as LocationRow;

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

it('renders active transits with cargo and closed history', async () => {
  render(
    <LogisticsView
      holdings={[]}
      locationsByUuid={
        new Map([
          [ORIGIN, loc(ORIGIN, 'Ruin Station')],
          [DEST, loc(DEST, 'MIC-L5')],
        ])
      }
      storageLocations={[loc(ORIGIN, 'Ruin Station'), loc(DEST, 'MIC-L5')]}
      materialsByUuid={new Map([[MAT, material]])}
      items={[]}
    />,
    { wrapper },
  );

  // active transit: transport, carrier, route, cargo chip, actions
  expect(await screen.findByText('Fat Bird')).toBeInTheDocument();
  expect(screen.getAllByText(/Ruin Station/).length).toBeGreaterThan(0);
  expect(screen.getByText('Stileron')).toBeInTheDocument();
  expect(screen.getByText('q681')).toBeInTheDocument();
  // milli-SCU: a box fill of 0.722 is shown as read, never rounded to 0.72 (042)
  expect(screen.getByText('0.722 SCU')).toBeInTheDocument();
  // 043: the cargo line shows the box it carries
  expect(screen.getByRole('img', { name: '1 × 1 SCU · 0.722' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /complete/i })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /discard/i })).toBeInTheDocument();

  // closed transit shows muted under History with the lost tag
  expect(screen.getByText(/history/i)).toBeInTheDocument();
  expect(screen.getByText('lost')).toBeInTheDocument();

  // the new-transit entry point exists
  expect(screen.getByRole('button', { name: /new transit/i })).toBeInTheDocument();
});
