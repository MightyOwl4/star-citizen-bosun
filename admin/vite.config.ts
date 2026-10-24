import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// ui and api live in the same container; the proxy keeps the browser
// on one origin
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 8701,
    proxy: {
      '/api': 'http://localhost:8700',
    },
    watch: {
      // linux container over a windows bind mount — poll, like web/
      usePolling: true,
    },
  },
});
