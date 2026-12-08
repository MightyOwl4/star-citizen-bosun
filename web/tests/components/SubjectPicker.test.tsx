/**
 * The lens rule subject picker across shelves (039, 050): materials
 * keep their two family buttons; a stash lens finds its categories —
 * the Stash's types and subtypes — by typing, and speaks of items.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { SubjectPicker, categoryLabel } from '@/components/LensRuleControls/SubjectPicker';

const CANDIDATES = [
  { uuid: 'helmet', name: 'Defiance Helmet', unit: 'count' as const },
  { uuid: 'pistol', name: 'Coda Pistol', unit: 'count' as const },
];
const nameOf = (u: string) => CANDIDATES.find((c) => c.uuid === u)?.name ?? u;

it('labels both vocabularies', () => {
  expect(categoryLabel('mineral')).toBe('minerals (ship-mining)');
  expect(categoryLabel('item:Armor')).toBe('all Armor');
  expect(categoryLabel('item:Armor/Helmet')).toBe('Armor › Helmet');
});

it('materials: the family buttons are there by default', () => {
  render(<SubjectPicker subjectUuids={null} subjectCategory={null} candidates={[]} nameOf={nameOf} onChange={() => {}} />);
  expect(screen.getByRole('button', { name: 'minerals' })).toBeInTheDocument();
  expect(screen.getByPlaceholderText('every material…')).toBeInTheDocument();
});

it('stash: no family buttons; a typed category replaces the subject, an item joins the set', () => {
  const onChange = vi.fn();
  const { rerender } = render(
    <SubjectPicker
      subjectUuids={null}
      subjectCategory={null}
      candidates={CANDIDATES}
      nameOf={nameOf}
      onChange={onChange}
      quickCategories={[]}
      searchCategories={[{ key: 'item:Armor', label: 'all Armor' }, { key: 'item:Armor/Helmet', label: 'Armor › Helmet' }]}
      noun="item"
    />,
  );
  expect(screen.queryByRole('button', { name: 'minerals' })).toBeNull();
  const box = screen.getByPlaceholderText('every item…');
  fireEvent.change(box, { target: { value: 'armor' } });
  fireEvent.click(screen.getByText('all Armor'));
  expect(onChange).toHaveBeenLastCalledWith({ subjectUuids: null, subjectCategory: 'item:Armor' });

  fireEvent.change(box, { target: { value: 'coda' } });
  fireEvent.click(screen.getByText('Coda Pistol'));
  expect(onChange).toHaveBeenLastCalledWith({ subjectUuids: ['pistol'], subjectCategory: null });

  // once an item is picked, categories are no longer offered
  rerender(
    <SubjectPicker
      subjectUuids={['pistol']}
      subjectCategory={null}
      candidates={CANDIDATES}
      nameOf={nameOf}
      onChange={onChange}
      quickCategories={[]}
      searchCategories={[{ key: 'item:Armor', label: 'all Armor' }]}
      noun="item"
    />,
  );
  fireEvent.change(screen.getByPlaceholderText('add…'), { target: { value: 'armor' } });
  expect(screen.queryByText('all Armor')).toBeNull();
});

it('a picked item category shows as one chip that clears to everything', () => {
  const onChange = vi.fn();
  render(
    <SubjectPicker
      subjectUuids={null}
      subjectCategory="item:Armor/Helmet"
      candidates={CANDIDATES}
      nameOf={nameOf}
      onChange={onChange}
      quickCategories={[]}
      noun="item"
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: /Armor › Helmet/ }));
  expect(onChange).toHaveBeenCalledWith({ subjectUuids: null, subjectCategory: null });
});
