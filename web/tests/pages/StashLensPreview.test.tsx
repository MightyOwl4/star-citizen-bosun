/**
 * 050: the stash lens preview — the Stash's rows lit by the lens. The
 * three verdicts, the switch between exposed and free, and a piece in
 * use that is named but never counted or clickable.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { StashLensPreview } from '@/pages/StashLensPreview';
import type { StashRow } from '@/lib/stash';
import type { StashLensLine } from '@/lib/stashLens';

const row = (name: string, quality: number, over: Partial<StashRow> = {}): StashRow =>
  ({
    key: `${name}|${quality}`, itemUuid: name, name, quality, type: 'Armor', subtype: 'Helmet',
    primeStat: null, ingredients: [], entries: [], patches: [], count: 0, ...over,
  }) as StashRow;

const LINES: StashLensLine[] = [
  { row: row('Defiance Helmet', 883, { primeStat: { name: 'Damage reduction', pct: '+45%' } }), held: 3, exposed: 3, inUse: 0, inKits: 1, inSets: 0 },
  { row: row('Defiance Core', 883, { subtype: 'Torso' }), held: 2, exposed: 1, inUse: 1, inKits: 0, inSets: 0 },
  { row: row('Coda Pistol', 963, { type: 'Personal Weapon', subtype: '—' }), held: 1, exposed: 0, inUse: 0, inKits: 0, inSets: 0 },
  { row: row('Stoneskin Undersuit', 500), held: 0, exposed: 0, inUse: 1, inKits: 0, inSets: 0 },
];

it('marks every free line with its verdict and counts what the lens exposes', () => {
  render(<StashLensPreview lines={LINES} showFiltered onRowClick={() => {}} />);
  const rows = screen.getAllByRole('row').slice(1);
  expect(rows.map((r) => r.getAttribute('data-verdict'))).toEqual(['full', 'part', 'none', 'in-use']);
  expect(rows[0]).toHaveTextContent('Defiance Helmet');
  expect(rows[0]).toHaveTextContent('+45% / q883');
  expect(rows[0]).toHaveTextContent("× 3 1 in kit");
  expect(rows[1]).toHaveTextContent('Armor › Torso');
  expect(rows[1]).toHaveTextContent('× 1 +1 in use');
  expect(rows[1]).toHaveAttribute('title', 'exposes 1 of 2');
  expect(rows[2]).toHaveTextContent('× 0');
  // a type with no subtype reads alone
  expect(rows[2]).toHaveTextContent(/Personal Weapon$|Personal Weaponq963/);
});

it('the switch shows the free count instead', () => {
  render(<StashLensPreview lines={LINES} showFiltered={false} onRowClick={() => {}} />);
  expect(screen.getByRole('columnheader', { name: 'Free' })).toBeInTheDocument();
  expect(screen.getAllByRole('row')[2]).toHaveTextContent('× 2 +1 in use');
});

it('a line opens its chain; a piece wholly in use says why and opens nothing', () => {
  const onRowClick = vi.fn();
  render(<StashLensPreview lines={LINES} showFiltered onRowClick={onRowClick} />);
  const rows = screen.getAllByRole('row').slice(1);
  fireEvent.click(rows[1]);
  expect(onRowClick).toHaveBeenCalledWith(LINES[1]);
  onRowClick.mockClear();
  fireEvent.click(rows[3]);
  expect(onRowClick).not.toHaveBeenCalled();
  expect(rows[3]).toHaveAttribute('title', expect.stringContaining('mounted or worn'));
  expect(rows[3]).toHaveTextContent('in use');
});
