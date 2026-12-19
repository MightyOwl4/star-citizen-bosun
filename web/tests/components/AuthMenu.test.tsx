import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  theme: 'nightshade',
  setTheme: vi.fn(),
  session: null as null | { user: { id: string; email: string; user_metadata: Record<string, unknown> } },
  signOut: vi.fn(),
}));
vi.mock('@/lib/auth', async (orig) => ({
  ...(await orig<typeof import('@/lib/auth')>()),
  useAuth: () => ({ session: state.session, loading: false, signOut: state.signOut }),
}));
// the chosen handle (00118) is the player's users row; absent here,
// so the menu falls back to the sign-in's name unless a test sets one
const profile = vi.hoisted(() => ({ handle: null as string | null }));
vi.mock('@/lib/api/profile', () => ({
  useProfile: () => ({ data: profile.handle === null ? undefined : { id: 'u-1', handle: profile.handle, handle_chosen: true } }),
}));
vi.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ theme: state.theme, setTheme: state.setTheme }),
}));
vi.mock('@/components/ProviderButton/ProviderButton', () => ({
  ProviderButtons: () => <button>Continue with Discord</button>,
}));

import { AuthMenu, monogram } from '@/components/AuthMenu/AuthMenu';

const show = (at = '/') =>
  render(
    <MemoryRouter initialEntries={[at]}>
      <AuthMenu />
    </MemoryRouter>,
  );

beforeEach(() => {
  state.session = { user: { id: 'u-1', email: 'owl@example.com', user_metadata: { full_name: 'mighty owl' } } };
  state.signOut.mockClear();
  state.setTheme.mockClear();
});

it('the monogram is the first letter or digit, never punctuation', () => {
  expect(monogram('mighty owl')).toBe('M');
  expect(monogram('_x_owl')).toBe('X');
  expect(monogram('42nd')).toBe('4');
  expect(monogram('…')).toBe('?');
});

it('signed in: one button holds the handle, Settings, Theme and sign out', () => {
  show();
  const button = screen.getByRole('button', { name: 'account: mighty owl' });
  expect(button).toHaveTextContent('M');
  expect(button).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(button);
  expect(button).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByText('mighty owl')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/settings');
  expect(screen.getByRole('link', { name: 'Logbook' })).toHaveAttribute('href', '/logbook');
  expect(screen.getByRole('button', { name: /Theme/ })).toHaveTextContent('Nightshade');
  fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
  expect(state.signOut).toHaveBeenCalledOnce();
});

it('choosing Settings closes the menu and tells the bar', () => {
  const onNavigate = vi.fn();
  render(
    <MemoryRouter>
      <AuthMenu onNavigate={onNavigate} />
    </MemoryRouter>,
  );
  const button = screen.getByRole('button', { name: /account:/ });
  fireEvent.click(button);
  fireEvent.click(screen.getByRole('link', { name: 'Settings' }));
  expect(onNavigate).toHaveBeenCalledOnce();
  expect(button).toHaveAttribute('aria-expanded', 'false');
});

it('signed out: Sign in opens the providers, and the theme is still within reach', () => {
  state.session = null;
  show();
  expect(screen.queryByRole('link', { name: 'Settings' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(screen.getByRole('button', { name: 'Continue with Discord' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Theme/ })).toBeInTheDocument();
});

it('Theme opens the theme dialog: four previews, a click wears one, Escape closes', () => {
  show();
  fireEvent.click(screen.getByRole('button', { name: /account:/ }));
  fireEvent.click(screen.getByRole('button', { name: /Theme/ }));
  const dialog = screen.getByRole('dialog', { name: 'Theme' });
  const options = screen.getAllByRole('radio');
  expect(options.map((o) => o.getAttribute('data-theme'))).toEqual(['onyx', 'nightshade', 'dune', 'sand']);
  expect(screen.getByRole('radio', { name: /Nightshade/ })).toHaveAttribute('aria-checked', 'true');
  fireEvent.click(screen.getByRole('radio', { name: /Sand/ }));
  expect(state.setTheme).toHaveBeenCalledWith('sand');
  expect(dialog).toBeInTheDocument(); // stays open to compare
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('shows the handle the player chose, not the name the sign-in came with', () => {
  profile.handle = 'Nightjar';
  show();
  expect(screen.getByRole('button', { name: 'account: Nightjar' })).toHaveTextContent('N');
  expect(screen.queryByText('mighty owl')).not.toBeInTheDocument();
  profile.handle = null;
});
