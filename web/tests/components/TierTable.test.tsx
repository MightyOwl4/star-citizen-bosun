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

it('names the unit of a per-unit price: a row counted in pieces says per piece (064)', () => {
  const perTier = Array.from({ length: 8 }, () => null) as TierTableRow['perTier'][number][];
  perTier[5] = {
    quantity: 0,
    qualityValue: 901,
    trade: { kioskTotal: 0, uexTotal: 0, worth: true, kioskUnit: null, uexUnit: 80_000, unreliable: false, reason: null },
  };
  render(<TierTable headerLabel="M" rows={[row({ perTier, total: 0, unit: 'count' })]} />);
  expect(screen.getByTitle('UEX per piece — clears your worth-the-trip bar')).toHaveTextContent('80k');
  expect(screen.queryByTitle(/per SCU/)).toBeNull();
});

it('a stale box description (042) draws the corner box mark in its stale kind; sound cells draw none', () => {
  const perTier = Array.from({ length: 8 }, () => null) as TierTableRow['perTier'][number][];
  perTier[4] = { quantity: 11.222, qualityValue: 874, hint: 'Everus Harbor: 3 × 4 SCU · full', stale: 'Everus Harbor: boxes stale since 2026-11-10 · total 11.222, boxes 12' };
  perTier[2] = { quantity: 2, qualityValue: 588, hint: 'MIC-L5: 1 × 2 SCU · full' };
  render(<TierTable headerLabel="Material" rows={[row({ perTier, total: 13.222 })]} />);
  const marks = screen.getAllByTestId('box-mark');
  expect(marks).toHaveLength(1);
  expect(marks[0]).toHaveAttribute('data-kind', 'stale');
  expect(marks[0]).toHaveAttribute('title', 'Everus Harbor: boxes stale since 2026-11-10 · total 11.222, boxes 12');
  // out of the flow: the number is alone in its span, the mark sits in the corner slot
  expect(screen.getByText('11.222').textContent).toBe('11.222');
  expect(screen.getByText('11.222').closest('td')).toHaveAttribute('title', 'Everus Harbor: 3 × 4 SCU · full');
});

it('a holding without boxes (042) or with undescribed stock (043 v2) draws the same muted mark; stale wins the colour', () => {
  const perTier = Array.from({ length: 8 }, () => null) as TierTableRow['perTier'][number][];
  perTier[4] = { quantity: 9.334, qualityValue: 860, unknown: 'MIC-L5: boxes unknown — scan or enter them' };
  perTier[3] = { quantity: 2.5, qualityValue: 700, partial: 'Everus Harbor: 0.5 SCU undescribed — scan to describe it' };
  perTier[2] = {
    quantity: 13,
    qualityValue: 588,
    stale: 'Everus Harbor: boxes stale since 2026-11-10 · total 11, boxes 12',
    unknown: 'MIC-L5: boxes unknown — scan or enter them',
  };
  render(<TierTable headerLabel="Material" rows={[row({ perTier, total: 24.834 })]} />);
  const marks = screen.getAllByTestId('box-mark');
  expect(marks).toHaveLength(3);
  expect(marks.map((m) => m.getAttribute('data-kind'))).toEqual(['owed', 'owed', 'stale']);
  expect(marks[0]).toHaveAttribute('title', 'MIC-L5: boxes unknown — scan or enter them');
  expect(marks[1]).toHaveAttribute('title', 'Everus Harbor: 0.5 SCU undescribed — scan to describe it');
  // one mark carries every note of its cell
  expect(marks[2]).toHaveAttribute('title', 'Everus Harbor: boxes stale since 2026-11-10 · total 11, boxes 12\nMIC-L5: boxes unknown — scan or enter them');
  expect(screen.getByText('9.334').closest('td')).not.toHaveAttribute('title');
});
