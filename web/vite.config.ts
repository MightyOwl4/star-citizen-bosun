import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';
import { version } from './package.json';

export default defineConfig({
  plugins: [react()],
  define: {
    // release version (package.json, bumped per web-* release) and the
    // deploying commit (Vercel build env; empty locally)
    __APP_VERSION__: JSON.stringify(version),
    __APP_COMMIT__: JSON.stringify(
      (process.env.VERCEL_GIT_COMMIT_SHA ?? '').slice(0, 7),
    ),
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    host: true,
    port: 5173,
    fs: {
      // allow imports from the repo-level shared/ contracts dir
      allow: ['..'],
    },
    watch: {
      // The dev server runs in a Linux container over a Windows bind mount;
      // inotify events don't cross that boundary, so poll.
      usePolling: true,
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: 'tests/setup.ts',
    css: false,
  },
});
