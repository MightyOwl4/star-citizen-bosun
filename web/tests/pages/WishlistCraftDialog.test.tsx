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
}

beforeEach(() => craftSpy.mockClear());

it('picking an exact quality reshapes the plan; mix restores the blend', async () => {
  mount();
  // the stocked location is auto-picked — the dialog opens craftable
  expect(screen.getByText('MIC-L5')).toBeInTheDocument();
  // greedy default: 0.03 q960 + 0.03 q912 → blend q936
  expect(screen.getByText(/products:/)).toHaveTextContent('q936 ×1');
  // the chooser is right there: the Σ mix and each held quality —
  // but the q960 CRUMB (0.03 < one unit's 0.06) is never offered as
  // an exact pick; it only serves the mix
  expect(screen.getByRole('button', { name: /mix Σq936/ })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /q960/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /q912\s*1/ }));
  // all-q912 now: blend, product and the single deduction line follow
  expect(screen.getByText(/products:/)).toHaveTextContent('q912 ×1');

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

it('an empty batch plan diagnoses per slot — the covered twin keeps its numbers', () => {
  // two slots share Ouratite; only 0.06 of q912 exists, so picking
  // q912 on BOTH starves the second slot — the first must NOT blank
  const TWIN: AllocEntry = {
    id: 8, tier: 0, position: 0, count: 1,
    slots: [0, 1].map((ordinal) => ({
      ordinal, subjectUuid: OURATITE, name: ordinal === 0 ? 'Ouratite A' : 'Ouratite B',
      qtyPerUnit: 0.06, unit: 'scu' as const, min: 747, max: 1000,
      stops: [747, 907, 1000], offset: 0,
    })),
  };
  const twinStock: StockRow[] = [
    { id: 1, subjectUuid: OURATITE, quality: 912, quantity: 0.06 },
    { id: 2, subjectUuid: OURATITE, quality: 800, quantity: 5 },
  ];
  render(
    <WishlistCraftDialog
      entryId={8}
      itemName="Twin"
      itemUuid="i-twin"
      entry={TWIN}
      stockByLocation={new Map([[LOC.uuid, twinStock]])}
      storageLocations={[LOC]}
      recordedBuild="4.10"
      onClose={() => {}}
    />,
  );
  // anchored: slot A's default mix labels itself "mix Σq912" too
  const q912Chips = () => screen.getAllByRole('button', { name: /^q912/ });
  expect(q912Chips()).toHaveLength(2); // one per slot's chooser
  fireEvent.click(q912Chips()[0]);
  expect(screen.getByText(/products:/)).not.toHaveTextContent('—'); // twin fell back to q800
  fireEvent.click(q912Chips()[1]);
  // now over-constrained: ×0, the starved slot says so, the covered
  // slot still shows its real (dimmed) q912 line — no blanket blank
  expect(screen.getByRole('button', { name: /Craft ×0/ })).toBeDisabled();
  expect(screen.getByText('not enough at this quality here')).toBeInTheDocument();
  expect(screen.getByText(/products:/)).toHaveTextContent('—');
  expect(screen.getByText('Ouratite A')).toBeInTheDocument();
  expect(screen.getAllByText('q912').length).toBeGreaterThanOrEqual(1);
  // both slots' unconstrained mixes are single-quality, so no mix chip
  // renders — re-clicking the selected chip releases the pick instead
  expect(screen.queryByRole('button', { name: /mix/ })).toBeNull();
  fireEvent.click(q912Chips()[1]);
  expect(screen.getByText(/products:/)).not.toHaveTextContent('—');
});
