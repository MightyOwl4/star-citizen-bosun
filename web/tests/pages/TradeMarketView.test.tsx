import { fireEvent, render, screen } from '@testing-library/react';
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

it('prices every tier of a held row from estimates, and lists unheld materials on demand (024)', () => {
  const book = buildPriceBook(
    [],
    [{
      uex_commodity_id: 5, commodity_uuid: STILERON, commodity_name: 'Stileron',
      price_buy_avg: null, price_sell_avg: 120_000, fetched_at: '',
    }],
    [
      // T2 held bucket answers from the q517 estimate; T5 is empty but priced
      { commodity_uuid: STILERON, quality: 517, operation: 'sell', price_per_scu: 790_000, blend_window: 'week',
        n_reliable: 3, n_unclassified: 2, n_storefront: 0, n_sold_out: 0, n_excluded: 0, spread: 0.1,
        unreliable: false, reason: null, computed_on: '', benchmark: null, benchmark_days: 0, benchmark_patches: 0, lifetime_listings: 0 },
      { commodity_uuid: STILERON, quality: 907, operation: 'sell', price_per_scu: 4_000_000, blend_window: 'month',
        n_reliable: 0, n_unclassified: 2, n_storefront: 1, n_sold_out: 0, n_excluded: 1, spread: 0.2,
        unreliable: true, reason: '2 listings · 1 storefront ignored', computed_on: '', benchmark: null, benchmark_days: 0, benchmark_patches: 0, lifetime_listings: 0 },
    ],
  );
  const { rerender } = render(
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
  expect(screen.getByText('2.37M aUEC')).toBeInTheDocument();
  // stock assessment (default): the empty T5 cell stays blank — you hold zero
  expect(screen.queryByText('q907')).toBeNull();
  expect(screen.getByTitle('UEX total — clears your worth-the-trip bar')).toHaveTextContent('2.37M');
  // per SCU: every cell shows unit prices — the held T2 bucket flips to 790k,
  // the empty T5 cell shows the q907 estimate with the glyph
  fireEvent.click(screen.getByLabelText('per unit'));
  expect(screen.getByText('q907')).toBeInTheDocument();
  expect(screen.getByTitle('UEX per SCU — clears your worth-the-trip bar')).toHaveTextContent('790k');
  expect(screen.getByTitle(/UEX per SCU.*unreliable: 2 listings · 1 storefront ignored/)).toHaveTextContent('4M');
  expect(screen.getByTestId('warn-mark')).toBeInTheDocument();

  // nothing held at all: the table is empty until "show unheld" is on
  rerender(
    <TradeMarketView
      holdings={[]}
      materials={[material, rawMaterial]}
      items={[]}
      allTiers={[]}
      reserved={new Map()}
      commodityByItem={new Map()}
      book={book}
    />,
  );
  expect(screen.getByText('Nothing held — nothing to evaluate.')).toBeInTheDocument();
  // per SCU is still on from above (state survives the rerender)
  fireEvent.click(screen.getByLabelText('show unheld'));
  expect(screen.getByText('Stileron')).toBeInTheDocument();
  expect(screen.getByText('q517')).toBeInTheDocument();
});
