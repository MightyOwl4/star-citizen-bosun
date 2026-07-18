import type { ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router';
import { queryClient } from '@/lib/query';
import { GameVersionProvider } from '@/app/gameVersion';

export function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <GameVersionProvider>
        <BrowserRouter>{children}</BrowserRouter>
      </GameVersionProvider>
    </QueryClientProvider>
  );
}
