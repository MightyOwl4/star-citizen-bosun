import { fireEvent, render, screen } from '@testing-library/react';
import { EditHoldingsDialog } from '@/components/EditHoldingsDialog/EditHoldingsDialog';

const set = vi.hoisted(() => ({ mutateAsync: vi.fn(async () => {}), isPending: false }));
const del = vi.hoisted(() => ({ mutate: vi.fn(), isPending: false }));
vi.mock('@/lib/api/materials', () => ({ useSetHolding: () => set, useDeleteHolding: () => del }));
const lost = vi.hoisted(() => ({ mutate: vi.fn(), isPending: false }));
vi.mock('@/lib/api/history', () => ({ useWriteOff: () => lost }));

beforeEach(() => vi.clearAllMocks());

const IRON = [
  { id: 1, item: 'Iron', place: 'Everus Harbor', quantity: 1.74, quality: 874, unit: 'scu' as const },
  { id: 2, item: 'Iron', place: 'MIC-L5 Modern Icarus Station', quantity: 0.4, quality: 900, unit: 'scu' as const },
];

it('a line goes dirty as you type, grows Save, and Save all wakes up; zero is not an edit', async () => {
  render(<EditHoldingsDialog title="Iron" holdings={IRON} allowQuality qualityOptions={[1000, 900, 874, 500, 0]} onClose={() => {}} />);
  const saveAll = screen.getByRole('button', { name: /Save all/ });
  expect(saveAll).toBeDisabled();
  expect(screen.queryByRole('button', { name: /^Save$/ })).toBeNull();

  fireEvent.change(screen.getByLabelText('quantity at Everus Harbor'), { target: { value: '2' } });
  fireEvent.change(screen.getByLabelText('quality at Everus Harbor'), { target: { value: '900' } });
  expect(screen.getByRole('button', { name: /^Save$/ })).toBeEnabled();
  expect(screen.getByRole('button', { name: /Save all \(1\)/ })).toBeEnabled();

  // an invalid draft keeps the line dirty but unsavable — and blocks Save all
  fireEvent.change(screen.getByLabelText('quantity at MIC-L5 Modern Icarus Station'), { target: { value: '0' } });
  expect(screen.getAllByRole('button', { name: /^Save$/ })[1]).toBeDisabled();
  expect(screen.getByRole('button', { name: /Save all \(2\)/ })).toBeDisabled();
  fireEvent.change(screen.getByLabelText('quantity at MIC-L5 Modern Icarus Station'), { target: { value: '0.4' } });

  fireEvent.click(screen.getByRole('button', { name: /Save all \(1\)/ }));
  await screen.findByRole('button', { name: /Save all/ });
  expect(set.mutateAsync).toHaveBeenCalledWith({ id: 1, quantity: 2, quality: 900 });
});

it('a quality off the band is offered only as what it already is', () => {
  render(<EditHoldingsDialog title="Iron" holdings={[{ id: 3, item: 'Iron', place: 'MIC-L5', quantity: 1.72, quality: 872, unit: 'scu' }]} allowQuality qualityOptions={[900, 874]} onClose={() => {}} />);
  const select = screen.getByLabelText('quality at MIC-L5') as HTMLSelectElement;
  expect([...select.options].map((o) => o.textContent)).toEqual(['872 (off band)', '900', '874']);
  expect(select.value).toBe('872');
});

it('items get no quality field; delete asks first and names the ship the unit sits on', () => {
  render(
    <EditHoldingsDialog
      title="Helix II · q822"
      holdings={[{ id: 200, item: 'Helix II q822', place: 'aboard MOLE · Digger', quantity: 1, quality: 822, unit: 'count', equippedOn: 'MOLE · Digger' }]}
      onClose={() => {}}
    />,
  );
  expect(screen.queryByLabelText(/quality at/)).toBeNull();
  expect(screen.getByRole('dialog')).toHaveTextContent('Deleting a unit equipped on a ship leaves its slot empty.');
  fireEvent.click(screen.getByRole('button', { name: 'delete aboard MOLE · Digger' }));
  expect(screen.getByRole('alertdialog')).toHaveTextContent('equipped on MOLE · Digger: the port will be left empty');
  expect(del.mutate).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
  expect(del.mutate).toHaveBeenCalledWith(200, expect.anything());
});

it('Stash lines offer Lost…: quantity + note go to the write-off, never to delete', () => {
  render(
    <EditHoldingsDialog
      title="Coda Pistol"
      holdings={[{ id: 7, item: 'Coda Pistol q500', place: 'Everus Harbor', quantity: 3, quality: 500, unit: 'count' }]}
      allowLost
      onClose={() => {}}
    />,
  );
  expect(screen.getByRole('dialog')).toHaveTextContent('Lost… writes a unit off as lost');
  fireEvent.click(screen.getByRole('button', { name: 'lost Everus Harbor' }));
  const dlg = screen.getByRole('alertdialog');
  expect(dlg).toHaveTextContent('Coda Pistol q500 · Everus Harbor');
  fireEvent.change(screen.getByLabelText('quantity lost'), { target: { value: '2' } });
  fireEvent.change(screen.getByLabelText('note'), { target: { value: 'died at Ruin Station' } });
  fireEvent.click(screen.getByRole('button', { name: 'Declare lost' }));
  expect(lost.mutate).toHaveBeenCalledWith({ id: 7, quantity: 2, note: 'died at Ruin Station' }, expect.anything());
  expect(del.mutate).not.toHaveBeenCalled();
});

it('materials get no Lost… action', () => {
  render(<EditHoldingsDialog title="Iron" holdings={IRON} allowQuality qualityOptions={[900, 874]} onClose={() => {}} />);
  expect(screen.queryByRole('button', { name: /^lost / })).toBeNull();
});

it('a line follows its holding when it changes underneath (a write-off), unless the user has typed in it', () => {
  const { rerender } = render(
    <EditHoldingsDialog title="P8" holdings={[{ id: 9, item: 'P8-SC SMG q947', place: 'MIC-L5', quantity: 2, quality: 947, unit: 'count' }]} allowLost onClose={() => {}} />,
  );
  rerender(
    <EditHoldingsDialog title="P8" holdings={[{ id: 9, item: 'P8-SC SMG q947', place: 'MIC-L5', quantity: 1, quality: 947, unit: 'count' }]} allowLost onClose={() => {}} />,
  );
  expect((screen.getByLabelText('quantity at MIC-L5') as HTMLInputElement).value).toBe('1');
  expect(screen.queryByRole('button', { name: /^Save$/ })).toBeNull();

  fireEvent.change(screen.getByLabelText('quantity at MIC-L5'), { target: { value: '5' } });
  rerender(
    <EditHoldingsDialog title="P8" holdings={[{ id: 9, item: 'P8-SC SMG q947', place: 'MIC-L5', quantity: 3, quality: 947, unit: 'count' }]} allowLost onClose={() => {}} />,
  );
  expect((screen.getByLabelText('quantity at MIC-L5') as HTMLInputElement).value).toBe('5');
});
