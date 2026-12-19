/**
 * Auth context (feature 006): wraps the Supabase session, keeps
 * session.ts's synchronous currentUserId() in step, and exposes
 * sign-in/out. Providers: Discord + Google only (no email regs).
 */
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase/client';
import { pageLink } from '@/lib/pageLink';
import { queryClient } from '@/lib/query';
import { currentUserId, setSessionUserId } from '@/lib/session';

export type AuthProviderName = 'discord' | 'google';

interface AuthState {
  session: Session | null;
  /** Resolved id every query runs as (session, or dev fallback pre-00016). */
  userId: string;
  /** True until the persisted session (if any) has been restored. */
  loading: boolean;
  signIn: (provider: AuthProviderName) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // onAuthStateChange fires INITIAL_SESSION after restore, then
    // SIGNED_IN / SIGNED_OUT / TOKEN_REFRESHED as they happen.
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      setSessionUserId(s?.user.id ?? null);
      setSession(s);
      setLoading(false);
      // a sign-out in another tab reaches this one through storage:
      // drop the cache here too (038 L6)
      if (event === 'SIGNED_OUT') queryClient.clear();
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const signIn = async (provider: AuthProviderName) => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      // the page, not the origin: signing in from a gated deep link puts
      // the user back exactly where they were headed (needs the
      // wildcard redirect patterns in the Supabase allow-list)
      options: { redirectTo: pageLink() },
    });
    if (error) throw new Error(error.message);
  };

  const signOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw new Error(error.message);
    // the previous account's rows must not sit in memory for gcTime
    // on a shared machine (038 L6); the next sign-in refetches
    queryClient.clear();
  };

  return (
    <AuthContext.Provider
      value={{ session, userId: session?.user.id ?? currentUserId(), loading, signIn, signOut }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth outside AuthProvider');
  return ctx;
}

/** Null outside AuthProvider — for components that must also render
 * in provider-less contexts (unit tests, storybook-style harnesses). */
export function useOptionalAuth(): AuthState | null {
  return useContext(AuthContext);
}

export interface DiscordIdentity {
  /** the Discord snowflake — digits only, URL built by the consumer */
  id: string;
  name: string;
}

/** The session's linked Discord identity, if the user signed in with
 * Discord (021 share links offer it as an opt-in contact). */
export function discordIdentity(session: Session): DiscordIdentity | null {
  const ident = session.user.identities?.find((i) => i.provider === 'discord');
  if (!ident) return null;
  const d = (ident.identity_data ?? {}) as Record<string, unknown>;
  const id =
    (typeof d.provider_id === 'string' && d.provider_id) ||
    (typeof ident.id === 'string' && ident.id) ||
    '';
  if (!/^\d{5,32}$/.test(id)) return null;
  const claims =
    d.custom_claims && typeof d.custom_claims === 'object'
      ? (d.custom_claims as Record<string, unknown>)
      : {};
  const name =
    (typeof claims.global_name === 'string' && claims.global_name) ||
    (typeof d.name === 'string' && d.name) ||
    (typeof d.full_name === 'string' && d.full_name) ||
    'Discord';
  return { id, name: name.slice(0, 64) };
}

/** Display name for the signed-in user (provider metadata, id tail last). */
export function displayHandle(session: Session): string {
  const meta = session.user.user_metadata as Record<string, unknown>;
  const name = meta.custom_claims && typeof meta.custom_claims === 'object'
    ? (meta.custom_claims as Record<string, unknown>).global_name
    : undefined;
  return (
    (typeof name === 'string' && name) ||
    (typeof meta.full_name === 'string' && meta.full_name) ||
    (typeof meta.name === 'string' && meta.name) ||
    (typeof meta.preferred_username === 'string' && meta.preferred_username) ||
    session.user.email ||
    session.user.id.slice(0, 8)
  );
}
