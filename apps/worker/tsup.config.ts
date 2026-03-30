import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: 'esm',
  target: 'node22',
  outDir: 'dist',
  clean: true,
  sourcemap: true,

  // Bundle workspace packages (e.g. @cryptoduels/shared) into the output.
  // This eliminates the need for pnpm workspace symlinks at runtime,
  // which Railway's Railpack does not preserve.
  noExternal: ['@cryptoduels/shared'],

  // Keep Node.js built-ins and npm dependencies external —
  // they are installed normally via node_modules.
  // (tsup externalizes node_modules by default; noExternal overrides it
  //  only for the packages listed above.)
});
