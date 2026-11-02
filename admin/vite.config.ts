import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// ui and api live in the same container; the proxy keeps the browser
// on one origin
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 8701,
    hmr: {
      // served at https://admin.bosun.localhost via the proxy — the
      // HMR client dials the TLS door, not the internal 8701
      clientPort: 443,
    },
    proxy: {
      '/api': 'http://localhost:8700',
    },
    watch: {
      // linux container over a windows bind mount — poll, like web/
      usePolling: true,
    },
  },
});
