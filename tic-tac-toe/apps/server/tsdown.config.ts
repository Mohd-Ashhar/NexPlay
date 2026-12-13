import { defineConfig } from 'tsdown';

/**
 * Production build: one ESM bundle for Node.
 *
 * - @ttt/shared is TypeScript source inside the monorepo, so it is inlined.
 * - Everything else stays an external import resolved from node_modules at runtime. The checks
 *   below fail the build if any other package would be bundled, or if the output imports a
 *   package that is not a runtime dependency (the production image installs only those).
 */
export default defineConfig({
  entry: ['src/index.ts'],
  format: 'esm',
  platform: 'node',
  target: 'node22',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  fixedExtension: false,
  deps: {
    alwaysBundle: [/^@ttt\//],
    onlyBundle: [], // no third-party package may be inlined
    onlyImport: ['@prisma/adapter-pg', '@prisma/client', 'express', 'socket.io', 'zod'],
  },
});
