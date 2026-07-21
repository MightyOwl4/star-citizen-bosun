import type { ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { Layout } from '@/app/Layout';
import { SignInGate } from '@/components/SignInGate/SignInGate';
import { useAuth } from '@/lib/auth';

/** The app makes little sense without an account: everything except
 * the home page requires a session. Signed out, the sign-in gate
 * renders IN PLACE — the URL is preserved and OAuth returns the user
 * to it. During session restore nothing renders (prevents deep links
 * flashing the gate on refresh). */
function RequireAuth({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth();
  if (loading) return null;
  if (!session) return <SignInGate />;
  return <>{children}</>;
}
import { HomePage } from '@/pages/HomePage';
import { CraftingPage } from '@/pages/CraftingPage';
import { CraftingDetailPage } from '@/pages/CraftingDetailPage';
import { CatalogPage } from '@/pages/CatalogPage';
import { FleetPage } from '@/pages/FleetPage';
import { ItemsPage } from '@/pages/ItemsPage';
import { MaterialsPage } from '@/pages/MaterialsPage';
import { CapturePage } from '@/pages/CapturePage';
import { PrivacyPage } from '@/pages/PrivacyPage';
import { IntegrationScmdbPage } from '@/pages/IntegrationScmdbPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { ThanksPage } from '@/pages/ThanksPage';
import { TradePage } from '@/pages/TradePage';

export function App() {
  // Re-key the whole route tree on the acting user so every mounted
  // page re-reads currentUserId() after sign-in/out.
  const { userId } = useAuth();
  return (
    <Routes key={userId}>
      <Route element={<Layout />}>
        <Route path="/" element={<HomePage />} />
        {/* "Materials" = the player's holdings (renamed from Inventory
            2026-07-18); the game-data browser moved to /catalog.
            Sub-tabs (holdings | logistics) are router-based. */}
        <Route path="/materials" element={<Navigate to="/materials/holdings" replace />} />
        <Route
          path="/materials/:tab"
          element={<RequireAuth><MaterialsPage /></RequireAuth>}
        />
        <Route
          path="/crafting"
          element={<RequireAuth><CraftingPage /></RequireAuth>}
        />
        <Route
          path="/crafting/:blueprintUuid"
          element={<RequireAuth><CraftingDetailPage /></RequireAuth>}
        />
        {/* "Items" = the player's owned-item inventory (012) — the
            Catalog stays the game-data browser */}
        <Route
          path="/items"
          element={<RequireAuth><ItemsPage /></RequireAuth>}
        />
        {/* "Fleet" = the player's ships (013); a ship's uuid doubles as
            an equipment-storage key in holdings */}
        <Route
          path="/fleet"
          element={<RequireAuth><FleetPage /></RequireAuth>}
        />
        {/* raw data browser — dev-only until it earns a public face */}
        {import.meta.env.DEV ? (
          <Route
            path="/catalog"
            element={<RequireAuth><CatalogPage /></RequireAuth>}
          />
        ) : (
          <Route path="/catalog" element={<Navigate to="/" replace />} />
        )}
        <Route path="/trade" element={<Navigate to="/trade/market" replace />} />
        <Route
          path="/trade/:tab"
          element={<RequireAuth><TradePage /></RequireAuth>}
        />
        {/* second-tier navigation is router-based so it survives
            refresh/deep links */}
        <Route path="/settings" element={<Navigate to="/settings/account" replace />} />
        <Route
          path="/settings/integrations/scmdb"
          element={<RequireAuth><IntegrationScmdbPage /></RequireAuth>}
        />
        <Route
          path="/settings/:tab"
          element={<RequireAuth><SettingsPage /></RequireAuth>}
        />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/thanks" element={<ThanksPage />} />
        {/* public teaser — propaganda may be consumed while signed out */}
        <Route path="/capture" element={<CapturePage />} />
        <Route path="/inventory" element={<Navigate to="/materials" replace />} />
      </Route>
    </Routes>
  );
}
