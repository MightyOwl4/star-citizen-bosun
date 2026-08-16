/**
 * Settings provider (014): one source of truth per auth state.
 * Anonymous → localStorage (public pages keep working); signed in →
 * the account's user_settings rows, with localStorage reduced to a
 * first-paint mirror (theme + font apply before React mounts — see
 * the index.html boot script). On authentication the frontend copy
 * migrates up once (backend empty) or is clobbered (backend wins).
 */
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchUserSettings, upsertUserSettings } from '@/lib/api/settings';
import { useAuth } from '@/lib/auth';
import { queryKeys } from '@/lib/query';
import {
  applyFontScale,
  loadPreferences,
  localPreferencesPresent,
  reduceToMirror,
  savePreferences,
  type Preferences,
} from '@/lib/preferences';
import { applyTheme, localThemePresent, storedTheme, type ThemeId } from '@/lib/theme';
import {
  handoffAction,
  prefsFromRecord,
  recordFromPrefs,
  themeFromRecord,
  type SettingsRecord,
} from '@/lib/settingsRecord';

interface SettingsState {
  prefs: Preferences;
  theme: ThemeId;
  setPref: <K extends keyof Preferences>(key: K, value: Preferences[K]) => void;
  setTheme: (id: ThemeId) => void;
}

// Provider-less fallback (component tests, isolated renders): behave
// like an anonymous session against localStorage. Not reactive — the
// provider supplies the live version in the real app.
const fallback: SettingsState = {
  get prefs() {
    return loadPreferences();
  },
  get theme() {
    return storedTheme();
  },
  setPref: (key, value) => savePreferences({ ...loadPreferences(), [key]: value }),
  setTheme: (id) => applyTheme(id),
};

const Ctx = createContext<SettingsState>(fallback);

export function useSettings(): SettingsState {
  return useContext(Ctx);
}

/** The typed preferences, hydrated for the current auth state. */
export function usePreferences(): Preferences {
  return useSettings().prefs;
}

const frontendPresent = () => localPreferencesPresent() || localThemePresent();

export function SettingsProvider({ children }: { children: ReactNode }) {
  const { session, userId } = useAuth();
  const qc = useQueryClient();
  const signedIn = session !== null;

  const { data: record, isError } = useQuery({
    queryKey: queryKeys.settings(userId ?? ''),
    enabled: signedIn,
    queryFn: () => fetchUserSettings(userId!),
    staleTime: Infinity,
  });

  // anonymous values live in state so edits re-render
  const [anonPrefs, setAnonPrefs] = useState<Preferences>(loadPreferences);
  const [anonTheme, setAnonTheme] = useState<ThemeId>(storedTheme);

  // The migrate branch serves the frontend values synchronously while
  // the upsert runs — a fresh account never flashes defaults.
  const effective = useMemo(() => {
    if (!signedIn) return { prefs: anonPrefs, theme: anonTheme };
    if (record === undefined) {
      // account store unreachable (outage, missing migration — the
      // user_settings 404s of web-0.3.6 blanked the whole app): run on
      // the local copy, change nothing, migrate nothing. Settings are
      // never worth blocking the app over.
      if (isError) return { prefs: loadPreferences(), theme: storedTheme() };
      return null; // still loading — gated below, like RequireAuth
    }
    if (handoffAction(Object.keys(record).length === 0, frontendPresent()) === 'migrate') {
      return { prefs: loadPreferences(), theme: storedTheme() };
    }
    return { prefs: prefsFromRecord(record), theme: themeFromRecord(record) };
  }, [signedIn, record, isError, anonPrefs, anonTheme]);

  // ---- the authentication handoff, once per account -----------------
  const handedOff = useRef<string | null>(null);
  useEffect(() => {
    if (!signedIn || record === undefined || !userId) return;
    if (handedOff.current === userId) return;
    handedOff.current = userId;
    if (handoffAction(Object.keys(record).length === 0, frontendPresent()) === 'migrate') {
      const local = loadPreferences();
      const migrated = recordFromPrefs(local, storedTheme());
      qc.setQueryData(queryKeys.settings(userId), migrated);
      // the frontend copy is destroyed only once the backend holds it —
      // a failed push keeps it intact and the next session retries
      upsertUserSettings(userId, migrated)
        .then(() => reduceToMirror(local.fontScale))
        .catch((e) => console.warn('[settings] migration failed, kept local:', e));
    } else {
      // backend wins: the frontend copy becomes a mirror of it
      reduceToMirror(prefsFromRecord(record).fontScale);
    }
  }, [signedIn, record, userId, qc]);

  // ---- DOM side effects (theme attribute, root font size) -----------
  // applyTheme also persists bosun.theme: the anonymous store when
  // signed out, the first-paint mirror when signed in — same motion.
  useEffect(() => {
    if (!effective) return;
    applyTheme(effective.theme);
    applyFontScale(effective.prefs.fontScale);
  }, [effective]);

  const setPref = <K extends keyof Preferences>(key: K, value: Preferences[K]) => {
    if (!signedIn) {
      setAnonPrefs((prev) => {
        const next = { ...prev, [key]: value };
        savePreferences(next);
        return next;
      });
      return;
    }
    if (!userId) return;
    qc.setQueryData<SettingsRecord>(queryKeys.settings(userId), (old) => ({
      ...(old ?? {}),
      [key]: String(value),
    }));
    upsertUserSettings(userId, { [key]: String(value) }).catch((e) =>
      console.warn('[settings] save failed:', e),
    );
    if (key === 'fontScale') reduceToMirror(value as Preferences['fontScale']);
  };

  const setTheme = (id: ThemeId) => {
    if (!signedIn) {
      setAnonTheme(id);
      return;
    }
    if (!userId) return;
    qc.setQueryData<SettingsRecord>(queryKeys.settings(userId), (old) => ({
      ...(old ?? {}),
      theme: id,
    }));
    upsertUserSettings(userId, { theme: id }).catch((e) =>
      console.warn('[settings] save failed:', e),
    );
  };

  if (effective === null) return null;

  return (
    <Ctx.Provider
      value={{ prefs: effective.prefs, theme: effective.theme, setPref, setTheme }}
    >
      {children}
    </Ctx.Provider>
  );
}
