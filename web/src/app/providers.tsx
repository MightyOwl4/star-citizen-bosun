import type { ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router';
import { queryClient } from '@/lib/query';
import { GameVersionProvider } from '@/app/gameVersion';
import { AuthProvider } from '@/lib/auth';

export function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <GameVersionProvider>
          <BrowserRouter>{children}</BrowserRouter>
        </GameVersionProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
