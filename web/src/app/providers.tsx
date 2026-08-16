import type { ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { BrowserRouter } from 'react-router';
import { queryClient } from '@/lib/query';
import { GameVersionProvider } from '@/app/gameVersion';
import { SettingsProvider } from '@/app/settings';
import { AuthProvider } from '@/lib/auth';

export function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <SettingsProvider>
          <GameVersionProvider>
            <BrowserRouter>{children}</BrowserRouter>
          </GameVersionProvider>
        </SettingsProvider>
      </AuthProvider>
      {/* dev-only cache inspector — tree-shaken out of production
          builds by the package itself when NODE_ENV=production */}
      {import.meta.env.DEV && <ReactQueryDevtools initialIsOpen={false} />}
    </QueryClientProvider>
  );
}
