/**
 * 043: the lock line stays the exact number — no "+bound" suffix on
 * the cell or the total — and is plain text: the cell around it is
 * the click target, the Total cell too (onTotalClick).
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { TierTable, type TierTableRow } from '@/components/TierTable/TierTable';

const row = (partial: Partial<TierTableRow>): TierTableRow => ({
  key: 'gold',
  header: 'Gold',
  perTier: Array.from({ length: 8 }, () => null),
  total: 0,
  unit: 'scu',
  ...partial,
});

const boxedRow = () => {
  const perTier = Array.from({ length: 8 }, () => null) as TierTableRow['perTier'][number][];
  perTier[5] = { quantity: 2.202, qualityValue: 864, reserved: 0.4, hardReserved: 0.1, bound: 0.6 };
  return row({ perTier, total: 2.202, reservedTotal: 0.4, hardTotal: 0.1, boundTotal: 0.6 });
};

it('draws the lock as the exact number with the hard chip, and says nothing about bound', () => {
  render(<TierTable headerLabel="Material" rows={[boxedRow()]} />);
  expect(screen.queryByText(/bound/)).toBeNull();
  expect(screen.getAllByText('0.4')).toHaveLength(2); // the cell and the total
  expect(screen.getAllByText('0.1')).toHaveLength(2);
  expect(screen.queryByRole('button')).toBeNull(); // plain text, no button inside the cell
  expect(document.querySelectorAll('td[data-clickable]')).toHaveLength(0);
});

it('the whole cell is the click target, the Total cell through onTotalClick', () => {
  const onCellClick = vi.fn();
  const onTotalClick = vi.fn();
  render(<TierTable headerLabel="Material" rows={[boxedRow()]} onCellClick={onCellClick} onTotalClick={onTotalClick} />);
  const clickable = document.querySelectorAll('td[data-clickable]');
  expect(clickable).toHaveLength(2); // the one held tier cell and the total
  fireEvent.click(screen.getAllByText('0.4')[0]); // on the lock line itself
  expect(onCellClick).toHaveBeenLastCalledWith(expect.objectContaining({ key: 'gold' }), 5);
  fireEvent.click(clickable[1]);
  expect(onTotalClick).toHaveBeenLastCalledWith(expect.objectContaining({ key: 'gold' }));
});
