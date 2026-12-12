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

it('one line per material: recipes, then a count per stat that drills down', () => {
  const onProp = vi.fn();
  render(
    <CraftUseSummary
      summaries={[borase]}
      nameOf={() => 'Borase'}
      propName={(k) => names[k]}
      activeProps={new Set(['hp'])}
      onProp={onProp}
    />,
  );
  expect(screen.getByText('83 recipes')).toBeTruthy();
  const coolant = screen.getByRole('button', { name: /Coolant Rating/ });
  expect(coolant.textContent).toContain('10');
  fireEvent.click(coolant);
  expect(onProp).toHaveBeenCalledWith('cool');
  expect(screen.getByRole('button', { name: /Integrity/ }).title).toMatch(/click to show all/);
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
      onProp={() => {}}
    />,
  );
  expect(screen.getAllByRole('listitem')).toHaveLength(SUMMARY_FOLD + 1);
  fireEvent.click(screen.getByRole('button', { name: '3 more materials …' }));
  expect(screen.getAllByRole('listitem')).toHaveLength(SUMMARY_FOLD + 4);
});
