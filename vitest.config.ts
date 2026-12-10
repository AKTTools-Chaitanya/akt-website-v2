import { defineConfig } from 'vitest/config';
import path from 'node:path';

// Test-only config: resolves the `@/*` path alias (matching tsconfig) so route handlers that import
// `@/lib/...` can be unit-tested. Does NOT affect `next build` (Next uses its own tsconfig paths).
export default defineConfig({
  test: { environment: 'node' },
  resolve: { alias: { '@': path.resolve(__dirname, '.') } },
  // Use React's automatic JSX runtime (as Next does) so component tests need no `import React`.
  esbuild: { jsx: 'automatic' },
});
