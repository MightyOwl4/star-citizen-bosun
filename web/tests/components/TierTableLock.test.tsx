/**
 * 043: the lock line stays the exact number — no "+bound" suffix on
 * the cell or the total — and, given onLockClick, it is the button
 * that opens the claims dialog; its click never reaches the cell.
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
  expect(screen.queryByRole('button')).toBeNull(); // no onLockClick: plain text
});

it('with onLockClick the lock line is a button: the cell reports its tier, the total reports null, and the cell click stays quiet', () => {
  const onLockClick = vi.fn();
  const onCellClick = vi.fn();
  render(<TierTable headerLabel="Material" rows={[boxedRow()]} onLockClick={onLockClick} onCellClick={onCellClick} />);
  const locks = screen.getAllByRole('button', { name: 'reserved — boxes and claims' });
  expect(locks).toHaveLength(2);
  fireEvent.click(locks[0]);
  expect(onLockClick).toHaveBeenLastCalledWith(expect.objectContaining({ key: 'gold' }), 5);
  fireEvent.click(locks[1]);
  expect(onLockClick).toHaveBeenLastCalledWith(expect.objectContaining({ key: 'gold' }), null);
  expect(onCellClick).not.toHaveBeenCalled();
});
