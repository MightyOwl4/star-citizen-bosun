import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { InvitePage } from '@/pages/InvitePage';

let preview: Record<string, unknown> = { valid: false };
vi.mock('@/lib/supabase/client', () => ({
  supabase: {
    rpc: () => Promise.resolve({ data: preview, error: null }),
    from: () => ({}),
  },
}));

let session: object | null = null;
vi.mock('@/lib/auth', () => ({
  useAuth: () => ({ session, loading: false, signIn: vi.fn(), userId: 'me-uuid' }),
}));
vi.mock('@/lib/session', () => ({ currentUserId: () => 'me-uuid' }));
// the handle the other members will see (066)
vi.mock('@/lib/api/profile', () => ({
  useProfile: () => ({ data: session ? { id: 'me-uuid', handle: 'Nightjar', handle_chosen: true } : undefined }),
}));

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <MemoryRouter initialEntries={['/i/testcode123']}>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </MemoryRouter>
  );
}

const page = () => (
  <Routes>
    <Route path="/i/:code" element={<InvitePage />} />
  </Routes>
);

beforeEach(() => {
  session = null;
  preview = { valid: false };
});

it('logged out: only the static gate — no org details ever', async () => {
  preview = { valid: true, name: 'Secret Org', org_id: 1 };
  render(page(), { wrapper });
  expect(
    await screen.findByText(/invitation to join an organisation on Bosun/i),
  ).toBeInTheDocument();
  expect(screen.queryByText('Secret Org')).not.toBeInTheDocument();
});

it('logged in: the org shop window and the join button', async () => {
  session = {};
  preview = {
    valid: true,
    org_id: 7,
    name: 'Dust Runners',
    description: 'We haul.',
    discord_url: 'https://discord.gg/abc',
    rsi_url: null,
    member_count: 3,
    already_member: false,
  };
  render(page(), { wrapper });
  expect(await screen.findByText('Dust Runners')).toBeInTheDocument();
  // the name the other members will see, said before joining (066)
  expect(screen.getByText('Nightjar')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'change it in Settings' })).toHaveAttribute('href', '/settings/account');
  expect(screen.getByText('We haul.')).toBeInTheDocument();
  expect(screen.getByText('Discord')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /join Dust Runners/i })).toBeInTheDocument();
});

it('logged in: an invalid code says so and shows nothing else', async () => {
  session = {};
  render(page(), { wrapper });
  expect(await screen.findByText(/no longer valid/i)).toBeInTheDocument();
});

it('logged in: already a member links to the org', async () => {
  session = {};
  preview = { valid: true, org_id: 7, name: 'Dust Runners', already_member: true };
  render(page(), { wrapper });
  expect(await screen.findByText(/already a member/i)).toBeInTheDocument();
});
