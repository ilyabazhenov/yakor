import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  timeout: 40_000,
  workers: 4,
  fullyParallel: true,
  reporter: 'list',
  outputDir: 'test-results',
});
