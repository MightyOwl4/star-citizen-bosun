# Feature 014 — Settings sync · plan

- **00031_user_settings.sql**: (user_id FK users CASCADE, key text,
  value text, updated_at, PK (user_id, key)); own-rows RLS +
  authenticated grants; rls-audit AUTH_WRITE += user_settings.
- **lib/preferences.ts**: extract `sanitizePreferences(partial)` from
  loadPreferences (shared by the localStorage and DB paths); add
  `writeMirror(theme, fontScale)` + `reduceToMirror()` (drops
  non-display keys from bosun.preferences, keeps fontScale; theme key
  untouched — index.html boot script keeps working unmodified).
- **lib/api/settings.ts**: fetchUserSettings (rows → Record),
  upsertUserSetting(s); query key `['settings', userId]`.
- **app/SettingsProvider.tsx** (mounted inside AuthProvider in
  providers.tsx): context `{ prefs, theme, setPref, setTheme }`.
  - anon: state from loadPreferences()/storedTheme(); writes to
    localStorage (status quo).
  - authed: query user_settings; children gated until it settles
    (same posture as RequireAuth's session-restore null) so mount-time
    reads never flip; values = sanitize(DB over defaults).
  - handoff effect (once per session): DB empty && FE present →
    upsert all FE values then reduceToMirror(); DB non-empty →
    clobber mirror from DB. Then apply theme/font.
  - writes: upsert row (optimistic cache update); theme/font also
    writeMirror.
- **hooks/useTheme.ts** → re-export from the provider context.
- **Consumers** switch loadPreferences() → usePreferences():
  SettingsPage (editor binds context + setPref), MaterialsPage,
  BulkAddDialog, TradeMarketView.
- **Tests**: sanitizePreferences guards + handoff decision (pure fn
  `handoffAction(dbEmpty, feExists)`).
- Sandbox migration via dev-sync; prime rides the next release
  checklist.
