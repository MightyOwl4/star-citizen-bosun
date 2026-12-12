import { fireEvent, render, screen } from '@testing-library/react';
import {
  CraftAdvancedSearch, nextPropState, type PropChip,
} from '@/components/CraftAdvancedSearch/CraftAdvancedSearch';

const chips: PropChip[] = [
  { key: 'itemresource_coolantgeneration', name: 'Coolant Rating', tier: 'primary' },
  { key: 'health_maxhealth', name: 'Integrity', tier: 'tertiary' },
];

function form(over: Partial<Parameters<typeof CraftAdvancedSearch>[0]> = {}) {
  const calls = {
    onSource: vi.fn(), onLens: vi.fn(), onPicked: vi.fn(), onRank: vi.fn(),
    onProp: vi.fn(), onCoveredOnly: vi.fn(),
  };
  render(
    <CraftAdvancedSearch
      signedIn
      source="pick"
      lenses={[{ id: 7, name: 'Trade' }]}
      lensId={null}
      picked={['m-borase']}
      candidates={[{ uuid: 'm-borase', name: 'Borase', unit: 'scu' }]}
      nameOf={() => 'Borase'}
      rank="any"
      props={chips}
      propState={(k) => (k === 'health_maxhealth' ? 'exclude' : 'off')}
      coveredOnly={false}
      {...calls}
      {...over}
    />,
  );
  return calls;
}

it('a property chip cycles off → include → exclude → off', () => {
  expect(nextPropState('off')).toBe('include');
  expect(nextPropState('include')).toBe('exclude');
  expect(nextPropState('exclude')).toBe('off');
  const calls = form();
  fireEvent.click(screen.getByRole('button', { name: 'Coolant Rating: off' }));
  expect(calls.onProp).toHaveBeenCalledWith('itemresource_coolantgeneration', 'include');
  // an excluded one reads as "not …" and the next click clears it
  const excluded = screen.getByRole('button', { name: 'Integrity: exclude' });
  expect(excluded.textContent).toBe('not Integrity');
  fireEvent.click(excluded);
  expect(calls.onProp).toHaveBeenCalledWith('health_maxhealth', 'off');
});

it('picked materials are chips; the coverage toggle belongs to stock sources', () => {
  const calls = form();
  fireEvent.click(screen.getByRole('button', { name: 'Borase ✕' }));
  expect(calls.onPicked).toHaveBeenCalledWith([]);
  expect(screen.queryByRole('button', { name: /Fully covered/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'My Materials' }));
  expect(calls.onSource).toHaveBeenCalledWith('mine');
});

it('a lens source offers the lenses and the coverage toggle', () => {
  const calls = form({ source: 'lens', lensId: 7 });
  expect((screen.getByRole('combobox', { name: 'Lens' }) as HTMLSelectElement).value).toBe('7');
  fireEvent.click(screen.getByRole('button', { name: 'Fully covered' }));
  expect(calls.onCoveredOnly).toHaveBeenCalledWith(true);
});

it('a visitor only picks: the stock sources ask for a sign-in', () => {
  form({ signedIn: false });
  expect(screen.queryByRole('button', { name: 'My Materials' })).toBeNull();
  expect(screen.getByText(/sign in to search from your own stock/)).toBeTruthy();
});
