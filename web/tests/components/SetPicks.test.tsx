/**
 * 051: the set picks of a take dialog — one click adds a whole set,
 * and a piece taken alone names the set it breaks.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { SetPicks } from '@/components/SetPicks/SetPicks';

vi.mock('@/lib/api/stashSets', () => ({
  useStashSets: () => ({
    data: [
      {
        id: 'set-1',
        name: 'Defiance suit',
        pieces: [{ itemUuid: 'helmet', quality: 883 }, { itemUuid: 'core', quality: 883 }],
      },
    ],
  }),
}));

const rows = (helmet: number, core: number) => [
  { id: 1, itemUuid: 'helmet', quality: 883, available: 3, take: helmet },
  { id: 2, itemUuid: 'core', quality: 883, available: 2, take: core },
  { id: 3, itemUuid: 'pistol', quality: 500, available: 9, take: 0 },
];

it('offers each complete set and adds one of every piece', () => {
  const onAdd = vi.fn();
  render(<SetPicks rows={rows(0, 0)} verb="sell" onAdd={onAdd} />);
  fireEvent.click(screen.getByRole('button', { name: '+ Defiance suit · 0/2' }));
  expect(onAdd).toHaveBeenCalledWith([1, 2]);
  expect(screen.queryByRole('status')).toBeNull();
});

it('stops at the complete sets, and says what a lone piece breaks', () => {
  const { rerender } = render(<SetPicks rows={rows(2, 2)} verb="sell" onAdd={() => {}} />);
  expect(screen.getByRole('button', { name: '+ Defiance suit · 2/2' })).toBeDisabled();
  expect(screen.queryByRole('status')).toBeNull();
  // the third helmet is a spare: nothing breaks
  rerender(<SetPicks rows={rows(1, 0)} verb="sell" onAdd={() => {}} />);
  expect(screen.queryByRole('status')).toBeNull();
  rerender(<SetPicks rows={rows(2, 0)} verb="sell" onAdd={() => {}} />);
  expect(screen.getByRole('status')).toHaveTextContent('this breaks 1 of 2 “Defiance suit” here');
});

it('renders nothing where no set is complete', () => {
  const { container } = render(<SetPicks rows={rows(0, 0).slice(0, 1)} verb="load" onAdd={() => {}} />);
  expect(container).toBeEmptyDOMElement();
});
