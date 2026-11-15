/** 043: the lock line stays the exact number; the box-bound surplus is a muted suffix */
import { render, screen } from '@testing-library/react';
import { TierTable, type TierTableRow } from '@/components/TierTable/TierTable';

const row = (partial: Partial<TierTableRow>): TierTableRow => ({
  key: 'gold',
  header: 'Gold',
  perTier: Array.from({ length: 8 }, () => null),
  total: 0,
  unit: 'scu',
  ...partial,
});

it('appends "+bound" to a cell lock and to the row total lock when boxes pin a surplus', () => {
  const perTier = Array.from({ length: 8 }, () => null) as TierTableRow['perTier'][number][];
  perTier[5] = { quantity: 2.202, qualityValue: 864, reserved: 0.4, bound: 0.6 };
  render(
    <TierTable
      headerLabel="Material"
      rows={[row({ perTier, total: 2.202, reservedTotal: 0.4, boundTotal: 0.6 })]}
    />,
  );
  const notes = screen.getAllByText('+0.6 bound');
  expect(notes).toHaveLength(2);
  expect(notes[0]).toHaveAttribute('title', expect.stringContaining('neither free nor claimed'));
});

it('says nothing about bound when there is none', () => {
  const perTier = Array.from({ length: 8 }, () => null) as TierTableRow['perTier'][number][];
  perTier[5] = { quantity: 2, qualityValue: 864, reserved: 0.4 };
  render(<TierTable headerLabel="Material" rows={[row({ perTier, total: 2, reservedTotal: 0.4 })]} />);
  expect(screen.queryByText(/bound/)).toBeNull();
});
