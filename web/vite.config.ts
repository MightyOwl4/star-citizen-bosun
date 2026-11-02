import { defineConfig, type Plugin } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';
import { version } from './package.json';

const commit = (process.env.VERCEL_GIT_COMMIT_SHA ?? '').slice(0, 7);

// The deployed identity, fetchable at runtime: long-lived tabs poll
// /version.json and offer a reload when the deploy moved on — hashed
// chunks of the OLD deployment stop existing, so a stale session
// white-pages on its next lazy route without this.
const emitVersionJson = (): Plugin => ({
  name: 'bosun:emit-version-json',
  generateBundle() {
    this.emitFile({
      type: 'asset',
      fileName: 'version.json',
      source: JSON.stringify({ version, commit }),
    });
  },
});

export default defineConfig({
  plugins: [react(), emitVersionJson()],
  define: {
    // release version (package.json, bumped per web-* release) and the
    // deploying commit (Vercel build env; empty locally)
    __APP_VERSION__: JSON.stringify(version),
    __APP_COMMIT__: JSON.stringify(commit),
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    host: true,
    port: 5173,
    hmr: {
      // the page is served at https://bosun.localhost through the
      // nginx-proxy TLS door — the HMR client must dial the door
      // (443), not the container-internal 5173, which the
      // consolidated stack no longer publishes
      clientPort: 443,
    },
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
