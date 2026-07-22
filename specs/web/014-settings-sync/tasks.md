# Feature 014 — Settings sync · tasks

- [x] T1 Migration 00031_user_settings (own-rows RLS); rls-audit
      AUTH_WRITE += user_settings; sandbox migrated.
- [x] T2 lib/preferences: sanitizePreferences extraction, mirror
      helpers (reduceToMirror, localPreferencesPresent); lib/theme
      localThemePresent.
- [x] T3 lib/settingsRecord (record↔typed conversions + handoffAction)
      + tests; lib/api/settings transport.
- [x] T4 SettingsProvider (anon/authed source switch, gated hydration,
      auth handoff: migrate-then-mirror / clobber; provider-less
      fallback = anonymous mode).
- [x] T5 Consumers rewired: useTheme, SettingsPage, MaterialsPage,
      BulkAddDialog, TradeMarketView.
- [x] T6 Suites green (web 90, tools 45); typecheck + build.
