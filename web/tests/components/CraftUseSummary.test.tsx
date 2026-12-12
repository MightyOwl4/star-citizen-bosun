import { fireEvent, render, screen } from '@testing-library/react';
import { CraftUseSummary, SUMMARY_FOLD } from '@/components/CraftUseSummary/CraftUseSummary';
import type { SubjectSummary } from '@/lib/craftUses';

const borase: SubjectSummary = {
  subjectUuid: 'm-borase',
  recipes: 83,
  props: [
    { key: 'cool', tier: 'primary', recipes: 10 },
    { key: 'hp', tier: 'secondary', recipes: 73 },
  ],
};
const names: Record<string, string> = { cool: 'Coolant Rating', hp: 'Integrity' };

it('a count narrows to its material and its stat; the name to the material alone', () => {
  const onDrill = vi.fn();
  const onFocus = vi.fn();
  render(
    <CraftUseSummary
      summaries={[borase]}
      nameOf={() => 'Borase'}
      propName={(k) => names[k]}
      activeProps={new Set(['hp'])}
      focus={null}
      onFocus={onFocus}
      onDrill={onDrill}
    />,
  );
  expect(screen.getByText('83 recipes')).toBeTruthy();
  const coolant = screen.getByRole('button', { name: /Coolant Rating/ });
  expect(coolant.textContent).toContain('10');
  fireEvent.click(coolant);
  expect(onDrill).toHaveBeenCalledWith('m-borase', 'cool');
  fireEvent.click(screen.getByRole('button', { name: 'Borase' }));
  expect(onFocus).toHaveBeenCalledWith('m-borase');
});

it('a focused material is lit and one click releases it', () => {
  const onFocus = vi.fn();
  render(
    <CraftUseSummary
      summaries={[borase]}
      nameOf={() => 'Borase'}
      propName={(k) => names[k]}
      activeProps={new Set()}
      focus="m-borase"
      onFocus={onFocus}
      onDrill={() => {}}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Borase ✕', pressed: true }));
  expect(onFocus).toHaveBeenCalledWith(null);
});

it('a long list folds', () => {
  const many = Array.from({ length: SUMMARY_FOLD + 3 }, (_, i) => ({
    subjectUuid: `m-${i}`, recipes: 1, props: [],
  }));
  render(
    <CraftUseSummary
      summaries={many}
      nameOf={(u) => u}
      propName={(k) => k}
      activeProps={new Set()}
      focus={null}
      onFocus={() => {}}
      onDrill={() => {}}
    />,
  );
  expect(screen.getAllByRole('listitem')).toHaveLength(SUMMARY_FOLD + 1);
  fireEvent.click(screen.getByRole('button', { name: '3 more materials …' }));
  expect(screen.getAllByRole('listitem')).toHaveLength(SUMMARY_FOLD + 4);
});
