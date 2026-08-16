import { fireEvent, render, screen } from '@testing-library/react';
import { ElementCard } from '@/components/ElementTile/ElementCard';
import { ElementTile } from '@/components/ElementTile/ElementTile';
import type { MaterialRow } from '@/types/crafting';

it('renders as static text without onClick, button with it', () => {
  const { rerender } = render(<ElementTile code="Ag" />);
  expect(screen.getByText('Ag')).toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();

  const onClick = vi.fn();
  rerender(<ElementTile code="Ag" onClick={onClick} />);
  fireEvent.click(screen.getByRole('button', { name: 'Ag' }));
  expect(onClick).toHaveBeenCalled();
});

const base: MaterialRow = {
  uuid: 'r', name: 'Quantainium (Mineral)', kind: 'refined', unit: 'scu',
  tier: null, category: 'Mineral', refines_to_uuid: null,
  has_ship_mineables: false, has_ground_vehicle_mineables: false,
  has_harvestables: false, has_fps_mineables: false,
  density_g_per_cc: null, instability: null, resistance: null,
  volatility: null, volatility_health_decay: null, signature: null,
  image_url: null,
};

it('element card prefers the raw form scalars and shows tier constants', () => {
  const raw: MaterialRow = {
    ...base, uuid: 'q', name: 'Quantainium (Raw) (Raw_Minerals)',
    kind: 'raw_resource', refines_to_uuid: 'r', tier: 'legendary',
    density_g_per_cc: 20.45, instability: 1000, resistance: 0.95, volatility: 1,
    // deliberately set: the card must IGNORE this commodity-class value
    signature: 4700,
  };
  render(
    <ElementCard
      material={base}
      raw={raw}
      tiers={[
        { material_uuid: 'q', tier_index: 0, quality_value: 245, bracket_min: 0, bracket_max: 399, kind: 'gradation' },
        // special tiers (018) never render as T-cells
        { material_uuid: 'q', tier_index: -1, quality_value: 500, bracket_min: 500, bracket_max: 500, kind: 'dismantle' },
        { material_uuid: 'q', tier_index: -2, quality_value: 0, bracket_min: 0, bracket_max: 0, kind: 'shop' },
      ]}
      onClose={() => {}}
    />,
  );
  expect(screen.getByRole('heading', { name: 'Quantainium' })).toBeInTheDocument();
  expect(screen.getByText('20.45 g/cc')).toBeInTheDocument();
  expect(screen.getByText('1,000')).toBeInTheDocument(); // instability, separated
  expect(screen.getByText('legendary')).toBeInTheDocument();
  expect(screen.getByText('q245')).toBeInTheDocument();
  // the q500/q0 special rows stay out of the tier strip
  expect(screen.queryByText('q500')).not.toBeInTheDocument();
  expect(screen.queryByText('q0')).not.toBeInTheDocument();
  // scanner signature comes from the curated vocabulary (Quantainium
  // 3170), NOT the synced commodity-class value; legendary caps at ×2.
  // Base appears on the header tile, in the props grid, and as ×1.
  expect(screen.getAllByText('3,170')).toHaveLength(3);
  expect(screen.queryByText(/4,?700/)).not.toBeInTheDocument();
  expect(screen.getByText('×2')).toBeInTheDocument();
  expect(screen.getByText('6,340')).toBeInTheDocument();
  expect(screen.queryByText('×3')).not.toBeInTheDocument();
});

it('element card closes on Escape', () => {
  const onClose = vi.fn();
  render(<ElementCard material={base} tiers={[]} onClose={onClose} />);
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(onClose).toHaveBeenCalled();
});
