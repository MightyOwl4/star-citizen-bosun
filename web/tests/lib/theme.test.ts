import { applyTheme, storedTheme } from '@/lib/theme';

afterEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

it('defaults to nightshade when nothing is stored or the value is unknown', () => {
  expect(storedTheme()).toBe('nightshade');
  localStorage.setItem('bosun.theme', 'neon-pink');
  expect(storedTheme()).toBe('nightshade');
});

it('applies non-default themes via data-theme and persists', () => {
  applyTheme('sand');
  expect(document.documentElement.dataset.theme).toBe('sand');
  expect(storedTheme()).toBe('sand');
});

it('selecting nightshade clears the attribute (it is the :root default)', () => {
  applyTheme('dune');
  applyTheme('nightshade');
  expect(document.documentElement.dataset.theme).toBeUndefined();
  expect(storedTheme()).toBe('nightshade');
});
