import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  css: { postcss: {} },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
