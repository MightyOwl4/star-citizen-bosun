import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [react()],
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
