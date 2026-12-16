import { configDefaults, defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    environment: 'jsdom',
    globals: true,
    maxWorkers: 2,
    testTimeout: 30000,
    hookTimeout: 30000,
    exclude: [...configDefaults.exclude, 'evals/fixtures/**', 'evals/results/**'],
  },
});
