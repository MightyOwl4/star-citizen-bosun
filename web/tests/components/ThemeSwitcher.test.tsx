import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeSwitcher } from '@/components/ThemeSwitcher/ThemeSwitcher';

afterEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

it('lists the four themes and applies a pick to <html>', () => {
  render(<ThemeSwitcher />);
  const select = screen.getByRole('combobox');
  expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
    'Onyx',
    'Nightshade',
    'Dune',
    'Sand',
  ]);
  fireEvent.change(select, { target: { value: 'nightshade' } });
  expect(document.documentElement.dataset.theme).toBe('nightshade');
});
