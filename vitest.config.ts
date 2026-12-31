import { defineConfig } from 'vitest/config';

// Настройка разработчика не должна влиять на тесты: системные корни Node читает при запуске.
for (const k of ['NODE_USE_SYSTEM_CA', 'NODE_EXTRA_CA_CERTS', 'NODE_OPTIONS']) delete process.env[k];

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  test: {
    include: ['tests/**/*.test.{ts,tsx}'],
    globalSetup: 'tests/support/tidy.ts',
    testTimeout: 30_000,
    maxConcurrency: 6,
  },
});
