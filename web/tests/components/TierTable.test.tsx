import { fireEvent, render, screen } from '@testing-library/react';
import { TierTable, type TierTableRow } from '@/components/TierTable/TierTable';

function row(partial: Partial<TierTableRow>): TierTableRow {
  return {
    key: 'k',
    header: 'Row',
    perTier: Array.from({ length: 8 }, () => null),
    total: 0,
    unit: 'scu',
    ...partial,
  };
}

it('renders tiers descending with bracket ranges', () => {
  render(<TierTable headerLabel="Material" rows={[row({})]} />);
  const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
  expect(headers[0]).toBe('Material');
  expect(headers[1]).toBe('T7(999–1000)');
  expect(headers[8]).toBe('T0(0–399)');
  expect(headers[9]).toBe('Total');
  expect(headers).toHaveLength(10); // no actions column without actions
});

it('shows the actions column only when a row provides one', () => {
  render(
    <TierTable
      headerLabel="Material"
      rows={[row({ actions: <button>act</button> })]}
    />,
  );
  expect(screen.getAllByRole('columnheader')).toHaveLength(11);
  expect(screen.getByRole('button', { name: 'act' })).toBeInTheDocument();
});

it('fires onCellClick for populated cells only', () => {
  const onCellClick = vi.fn();
  const perTier = Array.from({ length: 8 }, () => null) as TierTableRow['perTier'][number][];
  perTier[1] = { quantity: 5, qualityValue: 588 };
  const r = row({ perTier, total: 5 });
  render(<TierTable headerLabel="M" rows={[r]} onCellClick={onCellClick} />);

  fireEvent.click(screen.getByText('5'));
  expect(onCellClick).toHaveBeenCalledWith(r, 1);
  // an empty cell (the · placeholder) must not fire
  fireEvent.click(screen.getAllByText('·')[0]);
  expect(onCellClick).toHaveBeenCalledTimes(1);
});
