import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
});

/**
 * Central query-key factory — never hand-write a key array in a hook.
 * Grow this as domains appear (ledger, wishlist, prices, …).
 */
export const queryKeys = {
  ledger: {
    all: ['ledger'] as const,
    byLocation: (location: string) => ['ledger', 'location', location] as const,
  },
} as const;
