import { useEffect, type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { Layout } from '@/app/Layout';
import { focusRevalidate } from '@/lib/query';
import { SectionRedirect } from '@/lib/sectionMemory';
import { SignInGate } from '@/components/SignInGate/SignInGate';
import { useAuth } from '@/lib/auth';

/** The app makes little sense without an account: everything except
 * the home page and the two crafting pages (053 — the library and a
 * recipe's calculator are game data only; a visitor's own stock,
 * marks, presets and wishlist need a session) requires a session. Signed out, the sign-in gate
 * renders IN PLACE — the URL is preserved and OAuth returns the user
 * to it. During session restore nothing renders (prevents deep links
 * flashing the gate on refresh). */
function RequireAuth({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth();
  if (loading) return null;
  if (!session) return <SignInGate />;
  return <>{children}</>;
}
import { LensShareSync } from '@/app/LensShareSync';
import { TimezoneSync } from '@/app/TimezoneSync';
import { Background } from '@/app/boundaries';
import { HandlePrompt } from '@/components/HandlePrompt/HandlePrompt';
import { OrgContributionSync } from '@/app/OrgContributionSync';
import { OrgLensShareSync } from '@/app/OrgLensShareSync';
import { UexFeedSync } from '@/app/UexFeedSync';
import { HomePage } from '@/pages/HomePage';
import { ChangelogPage } from '@/pages/ChangelogPage';
import { CommoditiesPage } from '@/pages/CommoditiesPage';
import { CraftingPage } from '@/pages/CraftingPage';
import { CraftingDetailPage } from '@/pages/CraftingDetailPage';
import { LockerPage } from '@/pages/LockerPage';
import { LogisticsPage } from '@/pages/LogisticsPage';
import { FleetPage } from '@/pages/FleetPage';
import { ShipPage } from '@/pages/ShipPage';
import { SharedShipPage } from '@/pages/SharedShipPage';
import { SharedLensPage } from '@/pages/SharedLensPage';
import { LensesPage } from '@/pages/LensesPage';
import { MaterialsPage } from '@/pages/MaterialsPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { OrgsArea } from '@/pages/OrgsArea';
import { InvitePage } from '@/pages/InvitePage';
import { RefinementPage } from '@/pages/RefinementPage';
import { HistoryPage } from '@/pages/HistoryPage';
import { CapturePage } from '@/pages/CapturePage';
import { McpPage } from '@/pages/McpPage';
import { PrivacyPage } from '@/pages/PrivacyPage';
import { TermsPage } from '@/pages/TermsPage';
import { IntegrationScmdbPage } from '@/pages/IntegrationScmdbPage';
import { IntegrationUexPage } from '@/pages/IntegrationUexPage';
import { LogbookPage } from '@/pages/LogbookPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { StashPage } from '@/pages/StashPage';
import { ThanksPage } from '@/pages/ThanksPage';
import { TradePage } from '@/pages/TradePage';
import { WishlistPage } from '@/pages/WishlistPage';

export function App() {
  // Re-key the whole route tree on the acting user so every mounted
  // page re-reads currentUserId() after sign-in/out. Signed out, userId
  // is the nil uuid — a truthy string — so the reconcilers gate on the
  // session itself: mounted for a visitor they hit lens_shares and
  // org_members with the anon key (BOSUN-B/C, "permission denied").
  const { session, userId } = useAuth();
  // another tab may have edited user data while this one napped —
  // regaining focus revalidates everything user-scoped
  useEffect(() => {
    const onFocus = () => {
      if (document.visibilityState === 'visible') focusRevalidate();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, []);
  return (
    <>
      {/* each app-level worker sits in its own quiet boundary: one that
          throws stops alone, and the pages carry on (066, F-18) */}
      {/* signed in, the client keeps LIVE lens share links fresh —
          the engine is TS-only, so the owner's session is the one
          place a live payload can be computed (00065) */}
      {session && <Background key={`sync-${userId}`}><LensShareSync /></Background>}
      {/* …and the org pools their attached lenses feed (022, 00069) */}
      {session && <Background key={`orgsync-${userId}`}><OrgContributionSync /></Background>}
      {/* …and, as an org owner, the org lenses' live links (00072) */}
      {session && <Background key={`orglenssync-${userId}`}><OrgLensShareSync /></Background>}
      {session && <Background key={`uexsync-${userId}`}><UexFeedSync /></Background>}
      {/* 060: the browser's time zone, kept for the logbook's days */}
      {session && <Background key={`tz-${userId}`}><TimezoneSync /></Background>}
      {/* 066: a handle nobody chose (a real name from the sign-in, or
          none at all) is asked for once, before it is shown to anyone */}
      {session && <Background key={`handle-${userId}`}><HandlePrompt /></Background>}
    <Routes key={userId}>
      <Route element={<Layout />}>
        <Route path="/" element={<HomePage />} />
        {/* "Storage" (020, 2026-08-16) = the kiosk's own term — one
            section for everything the player holds. Each tab is its
            own route so only the mounted tab's data hooks run. */}
        <Route path="/storage" element={<SectionRedirect section="/storage" fallback="/storage/materials" />} />
        <Route
          path="/storage/materials"
          element={<RequireAuth><MaterialsPage /></RequireAuth>}
        />
        <Route
          path="/storage/stash"
          element={<RequireAuth><StashPage /></RequireAuth>}
        />
        <Route
          path="/storage/commodities"
          element={<RequireAuth><CommoditiesPage /></RequireAuth>}
        />
        <Route
          path="/storage/logistics"
          element={<RequireAuth><LogisticsPage /></RequireAuth>}
        />
        <Route
          path="/storage/refinement"
          element={<RequireAuth><RefinementPage /></RequireAuth>}
        />
        <Route
          path="/storage/history"
          element={<RequireAuth><HistoryPage /></RequireAuth>}
        />
        <Route
          path="/storage/lenses"
          element={<RequireAuth><LensesPage /></RequireAuth>}
        />
        <Route
          path="/crafting"
          element={<CraftingPage />}
        />
        <Route
          path="/crafting/:blueprintUuid"
          element={<CraftingDetailPage />}
        />
        {/* "Wishlist" = crafting plans with allocation + pricing (015) */}
        <Route path="/wishlist" element={<SectionRedirect section="/wishlist" fallback="/wishlist/plan" />} />
        <Route
          path="/wishlist/:tab?"
          element={<RequireAuth><WishlistPage /></RequireAuth>}
        />
        {/* "Fleet" = the player's ships (013); a ship's uuid doubles as
            an equipment-storage key in holdings */}
        <Route
          path="/fleet"
          element={<RequireAuth><FleetPage /></RequireAuth>}
        />
        <Route
          path="/fleet/:shipId"
          element={<RequireAuth><ShipPage /></RequireAuth>}
        />
        {/* "Locker" = the character's gear (035): the worn loadout +
            kits; the worn kit's uuid doubles as a storage key too */}
        <Route
          path="/locker"
          element={<RequireAuth><LockerPage /></RequireAuth>}
        />
        {/* "Orgs" (022) = the loose conglomerate: virtual shared
            inventories over members' attached lenses. One route, two
            nested tab levels: org row on top, sections beneath */}
        <Route
          path="/orgs/:orgId?/:section?"
          element={<RequireAuth><OrgsArea /></RequireAuth>}
        />
        {/* the public share views (027d, 021) — no auth on purpose */}
        <Route path="/s/:slug" element={<SharedShipPage />} />
        <Route path="/l/:slug" element={<SharedLensPage />} />
        {/* the invitation page (022): public ROUTE, gated CONTENT —
            logged out it reveals nothing about the org */}
        <Route path="/i/:code" element={<InvitePage />} />
        <Route path="/trade" element={<SectionRedirect section="/trade" fallback="/trade/market" />} />
        <Route
          path="/trade/:tab"
          element={<RequireAuth><TradePage /></RequireAuth>}
        />
        {/* second-tier navigation is router-based so it survives
            refresh/deep links */}
        <Route path="/settings" element={<SectionRedirect section="/settings" fallback="/settings/account" />} />
        <Route
          path="/settings/integrations/scmdb"
          element={<RequireAuth><IntegrationScmdbPage /></RequireAuth>}
        />
        <Route
          path="/settings/integrations/uex"
          element={<RequireAuth><IntegrationUexPage /></RequireAuth>}
        />
        <Route
          path="/settings/:tab"
          element={<RequireAuth><SettingsPage /></RequireAuth>}
        />
        {/* 059: the logbook's own section — summaries and the raw events */}
        <Route path="/logbook" element={<Navigate to="/logbook/wealth" replace />} />
        <Route
          path="/logbook/:tab"
          element={<RequireAuth><LogbookPage /></RequireAuth>}
        />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/thanks" element={<ThanksPage />} />
        <Route path="/mcp" element={<McpPage />} />
        {/* public: what changed, release by release — the footer
            version deep-links its own entry */}
        <Route path="/changelog" element={<ChangelogPage />} />
        {/* public teaser — propaganda may be consumed while signed out */}
        <Route path="/capture" element={<CapturePage />} />
        {/* permanent redirects: Materials + Stash merged into Storage
            2026-08-16 (020); Inventory renamed Materials 2026-07-18.
            /materials/* also catches the bare path, /holdings, and any
            unknown old tab (the pre-020 forgiving fallback). */}
        <Route path="/materials/logistics" element={<Navigate to="/storage/logistics" replace />} />
        <Route path="/materials/refinement" element={<Navigate to="/storage/refinement" replace />} />
        <Route path="/materials/*" element={<Navigate to="/storage/materials" replace />} />
        <Route path="/stash" element={<Navigate to="/storage/stash" replace />} />
        <Route path="/inventory" element={<Navigate to="/storage" replace />} />
        {/* catch-all: a borked URL gets a themed dead end, not an
            empty background */}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
    </>
  );
}
