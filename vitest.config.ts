import { defineConfig } from 'vitest/config';
import { projectAliases } from './vite.config.ts';

export default defineConfig({
  resolve: {
    alias: projectAliases,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
