/**
 * The UEX setup page: a 40-character key enables "Check and save" and
 * goes to the relay; a connected account shows its handle, the
 * whole-SCU choice and a two-step forget.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IntegrationUexPage } from '@/pages/IntegrationUexPage';
import type { UexAccountRow } from '@/lib/api/uex';

let account: UexAccountRow | null = null;
const check = { mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false, data: undefined, error: null };
const forget = {
  mutate: vi.fn((_: undefined, opts?: { onSuccess?: () => void }) => opts?.onSuccess?.()),
  isPending: false,
  isError: false,
  error: null,
};
const setPref = vi.fn();

vi.mock('@/lib/supabase/client', () => ({ supabase: {} }));
vi.mock('@/lib/session', () => ({ currentUserId: () => 'user-1' }));
vi.mock('@/app/settings', () => ({
  useSettings: () => ({
    prefs: { uexStockRounding: 'cut', uexLensId: null, uexLocationOnly: true, uexMinListingAuec: 0 },
    setPref,
  }),
}));
vi.mock('@/lib/api/lenses', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/lenses')>()),
  useLenses: () => ({ data: { lenses: [{ id: 3, name: 'Ore', kind: 'materials', position: 0, created_at: '' }], rules: [] } }),
}));
vi.mock('@/lib/api/uex', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/uex')>()),
  useUexAccount: () => ({ data: account, isPending: false }),
  useCheckUexKey: () => check,
  useForgetUexKey: () => forget,
  useRelayPing: () => ({ isPending: false, isError: false, error: null, data: { ok: true, status: 'ok', dry_run: true } }),
}));

const mount = () =>
  render(
    <MemoryRouter>
      <IntegrationUexPage />
    </MemoryRouter>,
  );

describe('IntegrationUexPage', () => {
  beforeEach(() => {
    check.mutate.mockClear();
    forget.mutate.mockClear();
    setPref.mockClear();
  });

  it('not connected: a 40-character key unlocks the check and is sent trimmed', () => {
    account = null;
    mount();
    expect(screen.getByText('not connected')).toBeInTheDocument();
    expect(screen.getByTestId('relay-state')).toHaveTextContent('relay: ok · sandbox (dry runs)');
    const input = screen.getByLabelText('UEX secret key');
    const btn = screen.getByRole('button', { name: 'Check and save' });
    fireEvent.change(input, { target: { value: 'short' } });
    expect(btn).toBeDisabled();
    expect(screen.getByText(/exactly 40 characters \(5 so far\)/)).toBeInTheDocument();
    fireEvent.change(input, { target: { value: ` ${'k'.repeat(40)} ` } });
    expect(btn).toBeEnabled();
    fireEvent.click(btn);
    expect(check.mutate).toHaveBeenCalledWith('k'.repeat(40), expect.anything());
    // no rounding, no forget without an account
    expect(screen.queryByText('Whole SCU')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Forget key' })).toBeNull();
  });

  it('connected: handle, rounding choice, and forget needs a second click', () => {
    account = {
      user_id: 'user-1',
      uex_user_id: 12,
      uex_username: 'MightyOwl',
      status: 'ok',
      checked_at: '2026-11-19T10:00:00Z',
      pushes_day: null,
      pushes_today: 0,
    };
    mount();
    expect(screen.getByText('connected')).toBeInTheDocument();
    expect(screen.getByText('MightyOwl')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'round' }));
    expect(setPref).toHaveBeenCalledWith('uexStockRounding', 'round');
    fireEvent.change(screen.getByLabelText('UEX lens'), { target: { value: '3' } });
    expect(setPref).toHaveBeenCalledWith('uexLensId', 3);
    fireEvent.click(screen.getByRole('checkbox'));
    expect(setPref).toHaveBeenCalledWith('uexLocationOnly', false);
    fireEvent.click(screen.getByRole('button', { name: 'Forget key' }));
    expect(forget.mutate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, forget it' }));
    expect(forget.mutate).toHaveBeenCalledTimes(1);
    // forgetting the key unsets the UEX lens: no mark, no sync offer
    expect(setPref).toHaveBeenCalledWith('uexLensId', null);
  });

  it('a refused key reads as paused with the reason', () => {
    account = {
      user_id: 'user-1',
      uex_user_id: 12,
      uex_username: 'MightyOwl',
      status: 'user_not_verified',
      checked_at: '2026-11-19T10:00:00Z',
      pushes_day: null,
      pushes_today: 0,
    };
    mount();
    expect(screen.getByText('paused')).toBeInTheDocument();
    expect(screen.getByText(/paused: the UEX account is not RSI-verified/)).toBeInTheDocument();
  });
});
