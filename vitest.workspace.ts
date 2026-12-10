import { defineWorkspace } from 'vitest/config';

/**
 * Two projects so component tests get a DOM without disturbing the node-env contract suite:
 *   - `node`: every existing *.test.ts(x) EXCEPT component tests — unchanged `environment: 'node'`.
 *   - `dom` : component tests named `*.dom.test.tsx` — `environment: 'jsdom'` + Testing-Library setup.
 * Both inherit the `@` path alias from vitest.config.ts via `extends`. Component tests are marked by
 * the `.dom.test.tsx` suffix (not a folder) so a node and a dom test can live side by side.
 */
export default defineWorkspace([
  {
    extends: './vitest.config.ts',
    test: {
      name: 'node',
      environment: 'node',
      // Bounded to source dirs (not `**/*`) so the crawl never walks `.next`/build output.
      include: ['{lib,app,components,middleware}/**/*.test.{ts,tsx}', '*.test.{ts,tsx}'],
      exclude: ['**/node_modules/**', '**/.next/**', '**/*.dom.test.tsx'],
    },
  },
  {
    extends: './vitest.config.ts',
    test: {
      name: 'dom',
      environment: 'jsdom',
      include: ['{components,app,lib}/**/*.dom.test.tsx'],
      exclude: ['**/node_modules/**', '**/.next/**'],
      setupFiles: ['./test/vitest.setup.dom.ts'],
    },
  },
  {
    // Live-staging HTTP contract suite (Phase E). Every file self-gates on AKT_E2E=1 via describe.skip,
    // so in a normal run these are DISCOVERED but SKIPPED (no network). Run them against staging with:
    //   API_BASE_URL=https://<staging-host> AKT_E2E=1 npx vitest run --project e2e
    extends: './vitest.config.ts',
    test: {
      name: 'e2e',
      environment: 'node',
      include: ['test/e2e/**/*.e2e.test.ts'],
      exclude: ['**/node_modules/**', '**/.next/**'],
      testTimeout: 60_000,
    },
  },
]);
