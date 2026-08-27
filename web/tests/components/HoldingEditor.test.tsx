import { fireEvent, render, screen } from '@testing-library/react';
import { HoldingEditor } from '@/components/HoldingEditor/HoldingEditor';

const set = vi.hoisted(() => ({ mutate: vi.fn(), isPending: false }));
const del = vi.hoisted(() => ({ mutate: vi.fn(), isPending: false }));
vi.mock('@/lib/api/materials', () => ({ useSetHolding: () => set, useDeleteHolding: () => del }));

beforeEach(() => vi.clearAllMocks());

it('saves quantity (and quality for materials) only when changed and valid', () => {
  render(<HoldingEditor holding={{ id: 9, quantity: 1.74, quality: 874, unit: 'scu' }} label="Iron q874 at Everus Harbor" allowQuality />);
  const save = screen.getByRole('button', { name: 'Save' });
  expect(save).toBeDisabled();
  fireEvent.change(screen.getByLabelText('quantity'), { target: { value: '2' } });
  fireEvent.change(screen.getByLabelText('quality'), { target: { value: '900' } });
  expect(save).toBeEnabled();
  fireEvent.click(save);
  expect(set.mutate).toHaveBeenCalledWith({ id: 9, quantity: 2, quality: 900 }, expect.anything());
  // zero is not an edit
  fireEvent.change(screen.getByLabelText('quantity'), { target: { value: '0' } });
  expect(save).toBeDisabled();
});

it('items get no quality field; delete asks first and names the ship the unit sits on', () => {
  render(<HoldingEditor holding={{ id: 200, quantity: 1, quality: 822, unit: 'count' }} label="Helix II q822 at MIC-L5" equippedOn="MOLE · Digger" />);
  expect(screen.queryByLabelText('quality')).toBeNull();
  fireEvent.click(screen.getByTitle('delete this holding'));
  const dialog = screen.getByRole('alertdialog');
  expect(dialog).toHaveTextContent('equipped on MOLE · Digger: the port will be left empty');
  expect(del.mutate).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
  expect(del.mutate).toHaveBeenCalledWith(200, expect.anything());
});
