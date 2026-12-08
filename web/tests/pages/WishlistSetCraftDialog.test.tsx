/**
 * The set craft dialog (048): it only lets a UNIFORM craft through —
 * one exact quality per slot for every piece — and says why not.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { WishlistSetCraftDialog } from '@/pages/WishlistSetCraftDialog';
import type { AllocEntry, StockRow } from '@/lib/wishlistAllocation';
import type { LocationRow } from '@/types/crafting';

const craftSpy = vi.fn().mockResolvedValue(undefined);
vi.mock('@/lib/api/wishlist', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useCraftSet: () => ({ mutateAsync: craftSpy, isPending: false }),
}));
const createSetSpy = vi.fn().mockResolvedValue(undefined);
vi.mock('@/lib/api/stashSets', () => ({
  useStashSets: () => ({ data: [] }),
  useCreateStashSet: () => ({ mutateAsync: createSetSpy, isPending: false }),
}));
vi.mock('@/components/LocationPicker/LocationPicker', () => ({
  LocationPicker: ({
    picked,
    onPick,
    placeholder,
    locations,
  }: {
    picked: LocationRow | null;
    onPick: (l: LocationRow) => void;
    placeholder: string;
    locations: LocationRow[];
  }) => (
    <>
      <span>{picked ? picked.name : placeholder}</span>
      {locations.map((l) => (
        <button key={l.uuid} onClick={() => onPick(l)}>
          go {l.name}
        </button>
      ))}
    </>
  ),
}));

const GOOD = { uuid: 'l-good', name: 'Ruin Station' } as LocationRow;
const THIN = { uuid: 'l-thin', name: 'MIC-L5' } as LocationRow;
const OURATITE = 'mat-ouratite';

const entry = (id: number, qty: number): AllocEntry => ({
  id, tier: 1, position: id, count: 1,
  slots: [{ ordinal: 0, subjectUuid: OURATITE, name: 'Ouratite', qtyPerUnit: qty, unit: 'scu', min: 900, max: 900, stops: [], offset: 0 }],
});
const PIECES = [
  { entry: entry(11, 0.5), itemUuid: 'i-helmet', itemName: 'Defiance Helmet' },
  { entry: entry(12, 1.5), itemUuid: 'i-core', itemName: 'Defiance Core' },
];
const STOCK = new Map<string, StockRow[]>([
  // thin: q900 covers the helmet alone, not the set
  [THIN.uuid, [{ id: 1, subjectUuid: OURATITE, quality: 900, quantity: 1 }, { id: 2, subjectUuid: OURATITE, quality: 960, quantity: 5 }]],
  [GOOD.uuid, [{ id: 3, subjectUuid: OURATITE, quality: 900, quantity: 4 }]],
]);

function mount() {
  craftSpy.mockClear();
  createSetSpy.mockClear();
  const onClose = vi.fn();
  render(
    <WishlistSetCraftDialog
      name="q900"
      pieces={PIECES}
      craftedCount={1}
      stockByLocation={STOCK}
      storageLocations={[THIN, GOOD]}
      recordedBuild="4.10"
      onClose={onClose}
    />,
  );
  return onClose;
}

it('opens where the set crafts as wished and sends one whole plan', async () => {
  const onClose = mount();
  expect(screen.getByText('Ruin Station')).toBeInTheDocument();
  expect(screen.getByText(/1 already crafted, skipped/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Craft' }));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(craftSpy).toHaveBeenCalledWith({
    locationUuid: GOOD.uuid,
    recordedBuild: '4.10',
    crafts: [
      {
        itemUuid: 'i-helmet', quality: 900, wishlistEntryId: 11,
        slotQualities: [{ slotOrdinal: 0, quality: 900, materialUuid: OURATITE }],
        deductions: [{ holdingId: 3, take: 0.5 }],
      },
      {
        itemUuid: 'i-core', quality: 900, wishlistEntryId: 12,
        slotQualities: [{ slotOrdinal: 0, quality: 900, materialUuid: OURATITE }],
        deductions: [{ holdingId: 3, take: 1.5 }],
      },
    ],
  });
  // 051: the crafted lines become a Stash set, named after the suit
  expect(createSetSpy).toHaveBeenCalledWith({
    name: 'Defiance',
    pieces: [{ itemUuid: 'i-helmet', quality: 900 }, { itemUuid: 'i-core', quality: 900 }],
  });
});

it('where only an off-wish quality covers the set, nothing is chosen until the operator picks', () => {
  mount();
  fireEvent.click(screen.getByRole('button', { name: 'go MIC-L5' }));
  const craft = screen.getByRole('button', { name: 'Craft' });
  expect(craft).toBeDisabled();
  expect(screen.getByText(/a slot has no single quality for the whole set/)).toBeInTheDocument();
  // q900 (1 SCU) does not cover 2 SCU — only the q960 pile is offered, marked off wish
  expect(screen.queryByRole('button', { name: /^q900/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /^q960/ }));
  expect(craft).toBeEnabled();
});

it('a refused craft crafts nothing and says so', async () => {
  const onClose = mount();
  craftSpy.mockRejectedValueOnce(new Error('craft_set: not uniform'));
  fireEvent.click(screen.getByRole('button', { name: 'Craft' }));
  expect(await screen.findByText(/nothing crafted — craft_set: not uniform/)).toBeInTheDocument();
  expect(onClose).not.toHaveBeenCalled();
  expect(createSetSpy).not.toHaveBeenCalled();
});

it('pieces wanting two open on two suits when the stock covers them, and step down', async () => {
  craftSpy.mockClear();
  const two = PIECES.map((p) => ({ ...p, entry: { ...p.entry, count: 2 } }));
  render(
    <WishlistSetCraftDialog
      name="q900"
      pieces={two}
      craftedCount={0}
      stockByLocation={STOCK}
      storageLocations={[THIN, GOOD]}
      recordedBuild="4.10"
      onClose={vi.fn()}
    />,
  );
  // 4 SCU of q900 at Ruin Station covers 2 × (0.5 + 1.5)
  const suits = screen.getByRole<HTMLSelectElement>('combobox', { name: 'suits to craft' });
  expect(suits.value).toBe('2');
  // any number up to the most, never more
  expect([...suits.options].map((o) => o.value)).toEqual(['1', '2']);
  expect(screen.getByRole('button', { name: 'Craft' })).toBeEnabled();
  fireEvent.change(suits, { target: { value: '1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Craft' }));
  await waitFor(() => expect(craftSpy).toHaveBeenCalled());
  expect(craftSpy.mock.calls[0][0].crafts).toHaveLength(2);
});
