import { fireEvent, render, screen } from '@testing-library/react';
import { EditHoldingsDialog } from '@/components/EditHoldingsDialog/EditHoldingsDialog';

const set = vi.hoisted(() => ({ mutateAsync: vi.fn(async () => {}), isPending: false }));
const del = vi.hoisted(() => ({ mutate: vi.fn(), isPending: false }));
vi.mock('@/lib/api/materials', () => ({ useSetHolding: () => set, useDeleteHolding: () => del }));
const lost = vi.hoisted(() => ({ mutate: vi.fn(), isPending: false }));
vi.mock('@/lib/api/history', () => ({ useWriteOff: () => lost }));
const boxesApi = vi.hoisted(() => ({
  data: new Map<number, unknown[]>(),
  set: { mutateAsync: vi.fn(async () => 13.444), isPending: false },
}));
vi.mock('@/lib/api/boxes', () => ({
  useHoldingBoxes: () => ({ data: boxesApi.data }),
  useSetHoldingBoxes: () => boxesApi.set,
}));

beforeEach(() => {
  vi.clearAllMocks();
  boxesApi.data = new Map();
});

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

it('SCU lines take milli-SCU: a box fill of 0.722 saves as typed (042)', async () => {
  render(<EditHoldingsDialog title="Iron" holdings={IRON} allowQuality qualityOptions={[1000, 900, 874, 500, 0]} onClose={() => {}} />);
  const qty = screen.getByLabelText('quantity at Everus Harbor') as HTMLInputElement;
  expect(qty.step).toBe('0.001');
  expect(qty.min).toBe('0.001');
  fireEvent.change(qty, { target: { value: '0.722' } });
  fireEvent.click(screen.getByRole('button', { name: /Save all \(1\)/ }));
  await screen.findByRole('button', { name: /Save all/ });
  expect(set.mutateAsync).toHaveBeenCalledWith({ id: 1, quantity: 0.722, quality: 874 });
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
  expect(screen.getByRole('dialog')).toHaveTextContent('Deleting an equipped unit leaves its slot empty.');
  fireEvent.click(screen.getByRole('button', { name: 'delete aboard MOLE · Digger' }));
  expect(screen.getByRole('alertdialog')).toHaveTextContent('equipped (MOLE · Digger): the slot will be left empty');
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

// ---- Boxes (042) ----
const box = (p: Record<string, unknown>) => ({
  id: 1, holding_id: 1, capacity_scu: 4, fill_scu: 4, count: 1, source: 'manual', written_at: '2026-11-08T10:00:00Z',
  ...p,
});

it('the Boxes disclosure appears on SCU material lines only, and reads the stored boxes', () => {
  boxesApi.data = new Map([[1, [box({ count: 3 }), box({ id: 2, capacity_scu: 1, fill_scu: 0.722 })]]]);
  const { unmount } = render(
    <EditHoldingsDialog title="Iron" holdings={[{ ...IRON[0], quantity: 12.722 }]} allowQuality allowBoxes qualityOptions={[900, 874]} onClose={() => {}} />,
  );
  // drawn as glyphs; the exact text is the strip's label and each group's hover
  expect(screen.getByLabelText('3 × 4 SCU · full, 1 × 1 SCU · 0.722')).toBeInTheDocument();
  expect(screen.getByTitle('3 × 4 SCU · full')).toHaveTextContent('3×4');
  expect(screen.getByTitle('1 × 1 SCU · 0.722')).toHaveTextContent('0.722');
  expect(screen.queryByText(/stale since/)).toBeNull();
  unmount();

  // no flag (commodities, stash) → no disclosure; count units never get one
  render(<EditHoldingsDialog title="Iron" holdings={IRON} allowQuality qualityOptions={[900, 874]} onClose={() => {}} />);
  expect(screen.queryByText('Boxes')).toBeNull();
});

it('Copy puts the boxes on the clipboard as chat text, straight away, and says so for a moment', async () => {
  const writeText = vi.fn(async () => {});
  Object.assign(navigator, { clipboard: { writeText } });
  boxesApi.data = new Map([[1, [box({ count: 3 }), box({ id: 2, capacity_scu: 1, fill_scu: 0.722 })]]]);
  render(
    <EditHoldingsDialog title="Iron" holdings={[{ ...IRON[0], quantity: 12.722 }]} allowQuality allowBoxes qualityOptions={[900, 874]} onClose={() => {}} />,
  );
  const copy = screen.getByRole('button', { name: 'copy boxes at Everus Harbor as text' });
  expect(copy).toHaveTextContent('Copy');
  fireEvent.click(copy);
  expect(writeText).toHaveBeenCalledWith('4 SCU - 3 pcs\n0.722 SCU - 1 pcs');
  expect(await screen.findByText('Copied ✓')).toBeInTheDocument();
  expect(screen.queryByRole('dialog', { name: /copy/i })).toBeNull(); // no confirmation box
});

it('a holding whose boxes exceed it shows the over chip with both numbers (043 v2: stale = over)', () => {
  boxesApi.data = new Map([[1, [box({ count: 3 }), box({ id: 2, capacity_scu: 1, fill_scu: 0.722, written_at: '2026-11-10T09:00:00Z' })]]]);
  render(
    <EditHoldingsDialog title="Iron" holdings={[{ ...IRON[0], quantity: 11.222 }]} allowQuality allowBoxes qualityOptions={[900, 874]} onClose={() => {}} />,
  );
  expect(screen.getByText('over by 1.5 since 2026-11-10 · total 11.222, boxes 12.722')).toBeInTheDocument();
  expect(screen.queryByText(/undescribed/)).toBeNull();
  // Set total is live even without edits: the fix IS re-applying the boxes
  expect(screen.getByRole('button', { name: 'Set total from boxes' })).toBeEnabled();
});

it('a holding with more than its boxes describe is partial: the boxes hold, the rest is undescribed (043 v2)', () => {
  boxesApi.data = new Map([[1, [box({ count: 3 }), box({ id: 2, capacity_scu: 1, fill_scu: 0.722, written_at: '2026-11-10T09:00:00Z' })]]]);
  render(
    <EditHoldingsDialog title="Iron" holdings={[{ ...IRON[0], quantity: 13.5 }]} allowQuality allowBoxes qualityOptions={[900, 874]} onClose={() => {}} />,
  );
  expect(screen.getByText('+ 0.778 undescribed')).toBeInTheDocument();
  expect(screen.queryByText(/over by/)).toBeNull();
});

it('add a box line, fill it, set the total: the RPC gets the rounded specs', async () => {
  render(
    <EditHoldingsDialog title="Iron" holdings={IRON} allowQuality allowBoxes qualityOptions={[900, 874]} onClose={() => {}} />,
  );
  // two SCU lines → two disclosures; work in the first (Everus Harbor)
  expect(screen.getAllByText('unboxed')).toHaveLength(2);
  expect(screen.queryByRole('button', { name: 'Set total from boxes' })).toBeNull();
  fireEvent.click(screen.getAllByRole('button', { name: '+ box' })[0]);
  fireEvent.change(screen.getByLabelText('box count 1 at Everus Harbor'), { target: { value: '3' } });
  fireEvent.change(screen.getByLabelText('box size 1 at Everus Harbor'), { target: { value: '4' } });
  // the full toggle follows the size: 1 SCU full → 4 SCU full
  expect((screen.getByLabelText('box fill 1 at Everus Harbor') as HTMLInputElement).value).toBe('4');
  fireEvent.click(screen.getAllByRole('button', { name: '+ box' })[0]);
  fireEvent.change(screen.getByLabelText('box fill 2 at Everus Harbor'), { target: { value: '0.7224' } });
  expect(screen.getByText('= 12.722 SCU')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Set total from boxes' }));
  await screen.findByRole('button', { name: 'Set total from boxes' });
  expect(boxesApi.set.mutateAsync).toHaveBeenCalledWith({
    holdingId: 1,
    boxes: [
      { capacity: 4, fill: 4, count: 3 },
      { capacity: 1, fill: 0.7224, count: 1 },
    ],
  });
});

it('an overfilled box blocks Set total and says why; removing the last line offers Clear boxes', () => {
  boxesApi.data = new Map([[1, [box({})]]]);
  render(
    <EditHoldingsDialog title="Iron" holdings={[{ ...IRON[0], quantity: 4 }]} allowQuality allowBoxes qualityOptions={[900, 874]} onClose={() => {}} />,
  );
  fireEvent.change(screen.getByLabelText('box fill 1 at Everus Harbor'), { target: { value: '4.5' } });
  expect(screen.getByText('fill 4.5 exceeds a 4 SCU box')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Set total from boxes' })).toBeDisabled();

  fireEvent.click(screen.getByRole('button', { name: 'remove box 1 at Everus Harbor' }));
  fireEvent.click(screen.getByRole('button', { name: 'Clear boxes' }));
  expect(boxesApi.set.mutateAsync).toHaveBeenCalledWith({ holdingId: 1, boxes: [] });
});
