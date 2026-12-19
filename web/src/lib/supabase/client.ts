import { createClient } from '@supabase/supabase-js';
import { stripTokenFragment } from '@/lib/pageLink';
import type { Database } from '@/types/database.types';

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!url || !anonKey) {
  throw new Error(
    'Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY — copy .env.example to .env and fill it in.',
  );
}

// tokens in the address fragment are never a sign-in here — gone before
// the client looks at the address (066, audit F-20)
stripTokenFragment();

// PKCE flow (feature 006): the OAuth callback lands on any route with
// ?code=…; detectSessionInUrl exchanges it (verifier in localStorage)
// and strips the params. Session persists across reloads.
export const supabase = createClient<Database>(url, anonKey, {
  auth: {
    flowType: 'pkce',
    detectSessionInUrl: true,
    persistSession: true,
    autoRefreshToken: true,
  },
});
