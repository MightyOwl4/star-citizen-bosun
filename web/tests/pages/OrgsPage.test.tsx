import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { GameVersionProvider } from '@/app/gameVersion';
import { OrgPage } from '@/pages/OrgPage';
import { OrgsPage } from '@/pages/OrgsPage';

// Query-chain supabase mock with canned per-table rows.
const rows: Record<string, unknown[]> = { org_members: [], orgs: [], users: [] };

vi.mock('@/lib/supabase/client', () => {
  const chain = (table: string) => {
    const p: Record<string, unknown> = {};
    const self = () => p;
    for (const m of ['select', 'eq', 'in', 'order', 'range']) p[m] = self;
    p.then = (resolve: (v: unknown) => void) => resolve({ data: rows[table] ?? [], error: null });
    return p;
  };
  return { supabase: { from: chain, rpc: chain } };
});

vi.mock('@/lib/session', () => ({ currentUserId: () => 'me-uuid' }));

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <MemoryRouter initialEntries={['/orgs/7']}>
      <QueryClientProvider client={client}>
        <GameVersionProvider>{children}</GameVersionProvider>
      </QueryClientProvider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  rows.org_members = [];
  rows.orgs = [];
  rows.users = [];
});

it('OrgsPage shows the empty state with create/join forms', async () => {
  render(<OrgsPage />, { wrapper });
  expect(await screen.findByText(/not in any organisation yet/i)).toBeInTheDocument();
  expect(screen.getByLabelText(/create an org/i)).toBeInTheDocument();
  expect(screen.getByLabelText(/join with a code/i)).toBeInTheDocument();
});

it('OrgsPage lists a membership with role and state badges', async () => {
  rows.org_members = [
    { id: 1, org_id: 7, user_id: 'me-uuid', role: 'owner', lens_id: null, position: 0, joined_at: '2026-10-24T00:00:00Z' },
  ];
  rows.orgs = [{ id: 7, name: 'Dust Runners', default_lead_user_id: null, created_at: '2026-10-24T00:00:00Z' }];
  render(<OrgsPage />, { wrapper });
  expect(await screen.findByText('Dust Runners')).toBeInTheDocument();
  expect(screen.getByText('owner')).toBeInTheDocument();
  expect(screen.getByText('viewing')).toBeInTheDocument();
});

it('OrgPage announces the draft state and renders the roster', async () => {
  rows.org_members = [
    { id: 1, org_id: 7, user_id: 'me-uuid', role: 'owner', lens_id: 3, position: 0, joined_at: '2026-10-24T00:00:00Z' },
  ];
  rows.orgs = [{ id: 7, name: 'Dust Runners', default_lead_user_id: null, created_at: '2026-10-24T00:00:00Z' }];
  rows.users = [{ id: 'me-uuid', handle: 'pilot' }];
  render(
    <Routes>
      <Route path="/orgs/:orgId" element={<OrgPage />} />
    </Routes>,
    { wrapper },
  );
  expect(await screen.findByText('Dust Runners')).toBeInTheDocument();
  expect(await screen.findByText('draft')).toBeInTheDocument();
  expect(await screen.findByText('pilot')).toBeInTheDocument();
  expect(screen.getByText(/share links stay\s+off/i)).toBeInTheDocument();
});

it('OrgPage turns away a non-member', async () => {
  render(
    <Routes>
      <Route path="/orgs/:orgId" element={<OrgPage />} />
    </Routes>,
    { wrapper },
  );
  expect(await screen.findByText(/not a member of this organisation/i)).toBeInTheDocument();
});
