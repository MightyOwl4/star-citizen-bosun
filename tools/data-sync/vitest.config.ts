import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // once, before any test file: see tests/global-setup.ts
    globalSetup: ['tests/global-setup.ts'],
  },
});
