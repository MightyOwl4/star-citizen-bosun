/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
  /** Sentry DSN (028) — empty = reporting off (dev, CI, forks) */
  readonly VITE_SENTRY_DSN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

// build-time constants (vite define)
declare const __APP_VERSION__: string;
declare const __APP_COMMIT__: string;
