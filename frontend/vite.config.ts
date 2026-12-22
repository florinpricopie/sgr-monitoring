import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      reporter: ['text-summary', 'html'],
      reportOnFailure: true,
      thresholds: { lines: 90, statements: 90, functions: 85, branches: 80 },
    },
    projects: [
      {
        extends: true,
        test: { name: 'unit', environment: 'node', include: ['tests/unit/**/*.spec.{ts,mjs}'] },
      },
      {
        extends: true,
        test: { name: 'integration', environment: 'jsdom', include: ['tests/integration/**/*.spec.{ts,tsx}'] },
      },
    ],
  },
  server: {
    proxy: {
      '/api/': {
        target: process.env.BACKEND_URL ?? 'http://127.0.0.1:3000',
        rewrite: (path) => path.slice('/api'.length),
      },
    },
  },
});
