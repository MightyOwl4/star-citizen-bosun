/**
 * Mock session (feature 002, FR-007): the app acts as the seeded dev
 * user until the OAuth feature (Google/Discord, possibly RSI handle
 * verification; email registration explicitly rejected) replaces this
 * module's internals with a real Supabase session. This is the ONLY
 * place the app learns "who am I".
 */
const SEEDED_DEV_USER = '00000000-0000-4000-8000-000000000001';

export function currentUserId(): string {
  return import.meta.env.VITE_DEV_USER_ID ?? SEEDED_DEV_USER;
}
