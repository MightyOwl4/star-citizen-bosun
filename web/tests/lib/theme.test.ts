import { applyTheme, storedTheme } from '@/lib/theme';

afterEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

it('defaults to onyx when nothing is stored or the value is unknown', () => {
  expect(storedTheme()).toBe('onyx');
  localStorage.setItem('bosun.theme', 'neon-pink');
  expect(storedTheme()).toBe('onyx');
});

it('applies non-default themes via data-theme and persists', () => {
  applyTheme('sand');
  expect(document.documentElement.dataset.theme).toBe('sand');
  expect(storedTheme()).toBe('sand');
});

it('selecting onyx clears the attribute (it is the :root default)', () => {
  applyTheme('dune');
  applyTheme('onyx');
  expect(document.documentElement.dataset.theme).toBeUndefined();
  expect(storedTheme()).toBe('onyx');
});
