import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    include: ['src/**/*.spec.ts'],
    setupFiles: ['test/setup.ts'],
    env: {
      APPLE_WEB_CHECK_WORKER_ENABLED: 'true',
      APPLE_WEB_CHECK_WORKER_RUN_ON_STARTUP: 'true',
      APPLE_ACTION_WORKER_DISABLED: 'false',
      APPLE_BALANCE_WORKER_DISABLED: 'false'
    }
  }
});
