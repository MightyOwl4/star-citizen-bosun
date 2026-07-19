import { render, screen } from '@testing-library/react';
import { TradeMarketView } from '@/pages/TradeMarketView';
import { buildPriceBook } from '@/lib/trade';
import type { HoldingRow } from '@/types/materials';
import type { MaterialRow } from '@/types/crafting';

const STILERON = 'aaaaaaaa-0000-4000-8000-000000000001';

const noFlags = {
  has_ship_mineables: false, has_ground_vehicle_mineables: false,
  has_harvestables: false, has_fps_mineables: false,
  density_g_per_cc: null, instability: null, resistance: null,
  volatility: null, volatility_health_decay: null, signature: null,
};

const material: MaterialRow = {
  uuid: STILERON, name: 'Stileron (Metal)', kind: 'refined', unit: 'scu',
  tier: null, category: 'Metal', refines_to_uuid: null, ...noFlags,
  image_url: null,
};

const holding: HoldingRow = {
  id: 1, user_id: 'u', material_uuid: STILERON, item_uuid: null,
  location_uuid: 'loc', quality: 517, quantity: 3, unit: 'scu',
  recorded_build: 'b', updated_at: '',
};

it('renders valued buckets and the fleet total', () => {
  const book = buildPriceBook(
    [{
      item_uuid: STILERON, quality_tier: 2, operation: 'sell',
      listings_count: 10, price_avg: 800_000, price_avg_week: null,
      price_avg_month: 790_000, fetched_at: '',
    }],
    [],
  );
  render(
    <TradeMarketView
      holdings={[holding]}
      materialsByUuid={new Map([[STILERON, material]])}
      itemsByUuid={new Map()}
      commodityByItem={new Map()}
      book={book}
    />,
  );

  expect(screen.getByText('Stileron')).toBeInTheDocument();
  expect(screen.getByText('q517')).toBeInTheDocument();
  // 3 × 790,000 = grand total AND the row total, trader-style compact
  expect(screen.getAllByText('2.37M aUEC').length).toBeGreaterThan(0);
  expect(screen.getByText('@790k')).toBeInTheDocument();
});
