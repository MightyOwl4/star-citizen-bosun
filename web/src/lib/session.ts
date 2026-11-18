/**
 * The ONLY place the app learns "who am I" (FR-007, feature 006).
 *
 * Backed by the Supabase auth session: AuthProvider pushes the signed-
 * in user id here on every auth state change. Signed out, the nil
 * uuid is returned — it owns no rows, so every user-scoped query
 * comes back empty (RLS enforces the same server-side since 00016).
 */
const NOBODY = '00000000-0000-0000-0000-000000000000';

let sessionUserId: string | null = null;

/** Called exclusively by AuthProvider on auth state changes. */
export function setSessionUserId(id: string | null): void {
  sessionUserId = id;
}

export function currentUserId(): string {
  return sessionUserId ?? NOBODY;
}

/** false for a visitor: the anon key has no grant on user tables */
export function isSignedIn(): boolean {
  return sessionUserId !== null;
}
