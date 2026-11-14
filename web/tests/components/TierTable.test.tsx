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

it('prices an empty bucket per SCU and flags unreliable prices with a glyph, not dimness (024)', () => {
  const perTier = Array.from({ length: 8 }, () => null) as TierTableRow['perTier'][number][];
  perTier[5] = {
    quantity: 0,
    qualityValue: 907,
    trade: { kioskTotal: 0, uexTotal: 0, worth: true, kioskUnit: 120_000, uexUnit: 4_000_000, unreliable: true, reason: '2 listings' },
  };
  perTier[2] = {
    quantity: 3,
    qualityValue: 517,
    trade: { kioskTotal: 360_000, uexTotal: 2_370_000, worth: false, unreliable: false, reason: null },
  };
  render(<TierTable headerLabel="M" rows={[row({ perTier, total: 3 })]} />);
  // per-SCU pair for the empty bucket, titled as such
  expect(screen.getByTitle('kiosk per SCU (terminal average)')).toHaveTextContent('120k');
  const uex = screen.getByTitle(/UEX per SCU — clears your worth-the-trip bar · unreliable: 2 listings/);
  expect(uex).toHaveTextContent('4M');
  expect(screen.getByTestId('warn-mark')).toHaveAttribute('title', 'unreliable price: 2 listings');
  // the held bucket: totals, neutral (not dimmed), no glyph
  expect(screen.getByTitle('UEX total — below your thresholds')).toHaveTextContent('2.37M');
  expect(screen.getAllByTestId('warn-mark')).toHaveLength(1);
});

it('a stale box description (042) draws the warn glyph with the stale text; sound cells draw none', () => {
  const perTier = Array.from({ length: 8 }, () => null) as TierTableRow['perTier'][number][];
  perTier[4] = { quantity: 11.222, qualityValue: 874, hint: 'Everus Harbor: 3 × 4 SCU · full', stale: 'Everus Harbor: boxes stale since 2026-11-10 · total 11.222, boxes 12' };
  perTier[2] = { quantity: 2, qualityValue: 588, hint: 'MIC-L5: 1 × 2 SCU · full' };
  render(<TierTable headerLabel="Material" rows={[row({ perTier, total: 13.222 })]} />);
  expect(screen.getAllByTestId('stale-mark')).toHaveLength(1);
  expect(screen.getByTestId('stale-mark')).toHaveAttribute('title', 'Everus Harbor: boxes stale since 2026-11-10 · total 11.222, boxes 12');
  expect(screen.getByText('11.222').closest('td')).toHaveAttribute('title', 'Everus Harbor: 3 × 4 SCU · full');
});
