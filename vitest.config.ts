import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['scripts/*.test.ts', 'packages/**/*.test.ts', 'apps/web/src/**/*.test.ts'] },
});
