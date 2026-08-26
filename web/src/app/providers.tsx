import type { ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { BrowserRouter } from 'react-router';
import { queryClient } from '@/lib/query';
import { ErrorBoundary } from '@/lib/report';
import { ErrorPanel } from '@/components/ErrorPanel/ErrorPanel';
import { GameVersionProvider } from '@/app/gameVersion';
import { SettingsProvider } from '@/app/settings';
import { AuthProvider } from '@/lib/auth';

export function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <SettingsProvider>
          <GameVersionProvider>
            <BrowserRouter>
              {/* a render crash reports itself (028) and shows a
                  readable panel instead of a white page */}
              <ErrorBoundary fallback={({ eventId }) => <ErrorPanel eventId={eventId} />}>
                {children}
              </ErrorBoundary>
            </BrowserRouter>
          </GameVersionProvider>
        </SettingsProvider>
      </AuthProvider>
      {/* dev-only cache inspector — tree-shaken out of production
          builds by the package itself when NODE_ENV=production */}
      {import.meta.env.DEV && <ReactQueryDevtools initialIsOpen={false} />}
    </QueryClientProvider>
  );
}
