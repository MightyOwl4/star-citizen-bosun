import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import { ConnectionsSection } from '@/pages/ConnectionsSection';

const TOKEN = 'bsn_' + 'c'.repeat(64);
const state = vi.hoisted(() => ({
  rows: [] as Array<{ id: number; name: string; created_at: string; last_used_at: string | null }>,
  create: vi.fn(),
  revoke: vi.fn(),
}));

vi.mock('@/lib/api/connections', () => ({
  MCP_URL: 'https://mcp.example/mcp',
  CONNECTION_CAP: 10,
  useConnections: () => ({ data: state.rows, isLoading: false }),
  useCreateConnection: () => ({ mutateAsync: state.create, isPending: false, error: null }),
  useRevokeConnection: () => ({ mutate: state.revoke, isPending: false, error: null }),
}));

beforeEach(() => {
  state.rows = [];
  state.create.mockReset().mockResolvedValue(TOKEN);
  state.revoke.mockReset();
});

const show = () => render(<ConnectionsSection />, { wrapper: MemoryRouter });

it('says what a connection can read, that it cannot write, and where the data goes — before the button', () => {
  show();
  expect(screen.getByText(/what it can read/i)).toBeInTheDocument();
  expect(screen.getByText(/read-only by\s+construction/i)).toBeInTheDocument();
  expect(screen.getByText(/sent to the AI provider you\s+connect/i)).toBeInTheDocument();
  expect(screen.getByText(/no connections yet/i)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'New connection' })).toBeDisabled(); // needs a name
});

it('shows the token once, with the lines to paste', async () => {
  show();
  await userEvent.type(screen.getByLabelText('Connection name'), '  Claude on my laptop ');
  await userEvent.click(screen.getByRole('button', { name: 'New connection' }));
  expect(state.create).toHaveBeenCalledWith('Claude on my laptop');
  expect(await screen.findByText(TOKEN)).toBeInTheDocument();
  expect(screen.getByText(/cannot\s+show it again/i)).toBeInTheDocument();
  expect(screen.getByText(new RegExp(`claude mcp add --transport http bosun https://mcp.example/mcp --header "Authorization: Bearer ${TOKEN}"`))).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'I have copied it' }));
  expect(screen.queryByText(TOKEN)).not.toBeInTheDocument();
});

it('lists connections with last use and revokes only after a confirm', async () => {
  state.rows = [
    { id: 4, name: 'Claude on my laptop', created_at: '2026-12-12T09:00:00Z', last_used_at: null },
    { id: 5, name: 'Cursor', created_at: '2026-12-13T09:00:00Z', last_used_at: '2026-12-14T10:00:00Z' },
  ];
  show();
  expect(screen.getByText('last used never')).toBeInTheDocument();
  expect(screen.getByText('last used 2026-12-14')).toBeInTheDocument();
  await userEvent.click(screen.getAllByRole('button', { name: 'Revoke…' })[1]);
  expect(state.revoke).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'Revoke' }));
  expect(state.revoke).toHaveBeenCalledWith(5, expect.anything());
});

it('stops at ten', () => {
  state.rows = Array.from({ length: 10 }, (_, i) => ({ id: i, name: `c${i}`, created_at: '2026-12-12T09:00:00Z', last_used_at: null }));
  show();
  expect(screen.getByText(/ten connections is the limit/i)).toBeInTheDocument();
});
