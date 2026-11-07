/** Connection settings. The anon key is Supabase's PUBLIC key (it ships
 * in the web bundle); it only unlocks what RLS already grants everyone. */
export interface CatalogEnv {
  supabaseUrl: string;
  anonKey: string;
}

export const DEFAULT_SUPABASE_URL = 'https://tzzvoplvsgrygcarkkti.supabase.co';

export interface EnvVars {
  BOSUN_SUPABASE_URL?: string;
  BOSUN_SUPABASE_ANON_KEY?: string;
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
}

export function envFrom(vars: EnvVars): CatalogEnv {
  const supabaseUrl =
    vars.BOSUN_SUPABASE_URL ?? vars.SUPABASE_URL ?? DEFAULT_SUPABASE_URL;
  const anonKey = vars.BOSUN_SUPABASE_ANON_KEY ?? vars.SUPABASE_ANON_KEY ?? '';
  if (!anonKey) {
    throw new Error(
      'SUPABASE_ANON_KEY (or BOSUN_SUPABASE_ANON_KEY) is required — the public anon key; see mcp/README.md',
    );
  }
  return { supabaseUrl: supabaseUrl.replace(/\/+$/, ''), anonKey };
}
