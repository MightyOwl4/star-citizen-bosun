/**
 * The craft box's quality chooser (036): the material line opens
 * chips — the calculated mix, or ONE exact quality — and the pick
 * reshapes the deduction, the product quality and what gets crafted.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { WishlistCraftDialog } from '@/pages/WishlistCraftDialog';
import type { AllocEntry, StockRow } from '@/lib/wishlistAllocation';
import type { LocationRow } from '@/types/crafting';

const craftSpy = vi.fn().mockResolvedValue(undefined);
vi.mock('@/lib/api/stash', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useCraftItem: () => ({ mutateAsync: craftSpy }),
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
    <button onClick={() => onPick(locations[0])}>{picked ? picked.name : placeholder}</button>
  ),
}));

const LOC = { uuid: 'l1', name: 'MIC-L5' } as LocationRow;
const OURATITE = 'mat-ouratite';

// the Defiance Legs shape: one range slot needing 0.06 SCU; the
// location holds a 0.03 crumb of q960 and plenty of q912
const ENTRY: AllocEntry = {
  id: 7,
  tier: 0,
  position: 0,
  count: 1,
  slots: [
    {
      ordinal: 0, subjectUuid: OURATITE, name: 'Ouratite', qtyPerUnit: 0.06,
      unit: 'scu', min: 747, max: 1000, stops: [747, 907, 1000], offset: 0,
    },
  ],
};
const STOCK: StockRow[] = [
  { id: 1, subjectUuid: OURATITE, quality: 960, quantity: 0.03 },
  { id: 2, subjectUuid: OURATITE, quality: 912, quantity: 1 },
];

function mount() {
  render(
    <WishlistCraftDialog
      entryId={7}
      itemName="Defiance Legs Tactical"
      itemUuid="i-legs"
      entry={ENTRY}
      stockByLocation={new Map([[LOC.uuid, STOCK]])}
      storageLocations={[LOC]}
      recordedBuild="4.10"
      onClose={() => {}}
    />,
  );
  fireEvent.click(screen.getByText('Storage location…')); // pick MIC-L5
}

beforeEach(() => craftSpy.mockClear());

it('picking an exact quality reshapes the plan; mix restores the blend', async () => {
  mount();
  // greedy default: 0.03 q960 + 0.03 q912 → blend q936
  expect(screen.getByText(/products:/)).toHaveTextContent('q936 ×1');
  fireEvent.click(screen.getByRole('button', { name: /q936/ }));
  // the chooser offers the Σ mix and each held quality with its stock
  expect(screen.getByRole('button', { name: /mix Σq936/ })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /q912\s*1/ }));
  // all-q912 now: blend, product and the single deduction line follow
  expect(screen.getByText(/products:/)).toHaveTextContent('q912 ×1');
  expect(screen.getByRole('button', { name: /q912 ▾/ })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: /Craft ×1/ }));
  await vi.waitFor(() => expect(craftSpy).toHaveBeenCalledTimes(1));
  const input = craftSpy.mock.calls[0][0];
  expect(input.quality).toBe(912);
  expect(input.slotQualities).toEqual([
    { slotOrdinal: 0, quality: 912, materialUuid: OURATITE },
  ]);
  // one take, from the q912 stack only — the q960 crumb survives
  expect(input.deductions).toEqual([{ holdingId: 2, take: 0.06 }]);
});

it('a pick the location cannot cover says so instead of blanking the grid', () => {
  mount();
  fireEvent.click(screen.getByRole('button', { name: /q936/ }));
  fireEvent.click(screen.getByRole('button', { name: /q960/ })); // only 0.03 held, 0.06 needed
  expect(screen.getByText('not enough at this quality here')).toBeInTheDocument();
  expect(screen.getByText(/products:/)).toHaveTextContent('—');
  expect(screen.getByRole('button', { name: /Craft ×0/ })).toBeDisabled();
  // back to the mix — the chooser reopens from the shortfall row
  fireEvent.click(screen.getByRole('button', { name: /q960 ▾/ }));
  fireEvent.click(screen.getByRole('button', { name: /mix/ }));
  expect(screen.getByText(/products:/)).toHaveTextContent('q936 ×1');
});
