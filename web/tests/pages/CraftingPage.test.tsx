import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { GameVersionProvider } from '@/app/gameVersion';
import { CraftingPage } from '@/pages/CraftingPage';

// Minimal supabase mock: any query chain resolves to empty data.
vi.mock('@/lib/supabase/client', () => {
  const chain = () => {
    const p: Record<string, unknown> = {};
    const self = () => p;
    for (const m of ['select', 'eq', 'in', 'order', 'range']) p[m] = self;
    p.then = (resolve: (v: unknown) => void) => resolve({ data: [], error: null });
    return p;
  };
  return { supabase: { from: chain } };
});

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <GameVersionProvider>{children}</GameVersionProvider>
      </QueryClientProvider>
    </MemoryRouter>
  );
}

it('renders the empty-dataset hint when no version exists', async () => {
  render(<CraftingPage />, { wrapper });
  expect(await screen.findByText(/no dataset synced yet/i)).toBeInTheDocument();
});
