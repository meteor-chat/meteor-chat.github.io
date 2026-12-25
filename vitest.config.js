import { fileURLToPath } from 'node:url';
import { configDefaults, defineConfig } from 'vitest/config';
export default defineConfig({
  resolve: {
    alias: { 'cloudflare:workers': fileURLToPath(new URL('./tests/helpers/cloudflare-workers.js', import.meta.url)) },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    maxWorkers: 2,
    testTimeout: 30000,
    hookTimeout: 30000,
    exclude: [...configDefaults.exclude, 'evals/fixtures/**', 'evals/results/**'],
  },
});
