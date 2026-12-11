import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeDialog } from '@/components/ThemeDialog/ThemeDialog';

afterEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

it('previews the four themes and applies a pick to <html>', () => {
  render(<ThemeDialog onClose={() => {}} />);
  expect(screen.getAllByRole('radio').map((o) => o.getAttribute('data-theme'))).toEqual([
    'onyx',
    'nightshade',
    'dune',
    'sand',
  ]);
  fireEvent.click(screen.getByRole('radio', { name: /Dune/ }));
  expect(document.documentElement.dataset.theme).toBe('dune');
});
