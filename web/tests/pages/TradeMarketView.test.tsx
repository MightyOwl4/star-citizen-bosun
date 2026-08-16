import { render, screen } from '@testing-library/react';
import { TradeMarketView } from '@/pages/TradeMarketView';
import { buildPriceBook } from '@/lib/trade';
import type { HoldingRow } from '@/types/materials';
import type { MaterialRow } from '@/types/crafting';

const STILERON = 'aaaaaaaa-0000-4000-8000-000000000001';
const STILERON_RAW = 'aaaaaaaa-0000-4000-8000-000000000002';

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

// the aggregation recognizes refine-TARGETS as minerals — the raw ore
// pointing at Stileron makes the refined row appear
const rawMaterial: MaterialRow = {
  uuid: STILERON_RAW, name: 'Stileron (Ore)', kind: 'raw_resource', unit: 'scu',
  tier: null, category: 'Ore', refines_to_uuid: STILERON, ...noFlags,
  image_url: null,
};

const holding: HoldingRow = {
  id: 1, user_id: 'u', material_uuid: STILERON, item_uuid: null,
  location_uuid: 'loc', quality: 517, quantity: 3, unit: 'scu',
  recorded_build: 'b', updated_at: '',
};

it('renders the tier-table market with kiosk vs UEX trade lines', () => {
  const book = buildPriceBook(
    [{
      item_uuid: STILERON, quality_tier: 2, operation: 'sell',
      listings_count: 10, price_avg: 800_000, price_avg_week: null,
      price_avg_month: 790_000, fetched_at: '',
    }],
    [{
      uex_commodity_id: 5, commodity_uuid: STILERON, commodity_name: 'Stileron',
      price_buy_avg: null, price_sell_avg: 120_000, fetched_at: '',
    }],
  );
  render(
    <TradeMarketView
      holdings={[holding]}
      materials={[material, rawMaterial]}
      items={[]}
      allTiers={[]}
      reserved={new Map()}
      commodityByItem={new Map()}
      book={book}
    />,
  );

  expect(screen.getByText('Stileron')).toBeInTheDocument();
  // grand total AND the row value both say 2.37M (3 × 790k)
  expect(screen.getByText('2.37M aUEC')).toBeInTheDocument();
  expect(screen.getAllByText('2.37M').length).toBeGreaterThan(0);
  // the cell trade line: kiosk 360k (3 × 120k) vs UEX 2.37M, worth it
  expect(screen.getByText('360k')).toBeInTheDocument();
  expect(screen.getByTitle(/clears your worth-the-trip bar/)).toBeInTheDocument();
});
