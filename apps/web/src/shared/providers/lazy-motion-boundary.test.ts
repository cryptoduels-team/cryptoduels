/**
 * The lazy-motion boundary — a regression pin with a measured failure mode.
 *
 * `sileo` imports the full `motion` component from `motion/react`, and the command
 * palette imports `m` directly. Imported statically from `app/layout.tsx`, those
 * two dragged motion's DOM feature set plus motion's core into the first load of
 * every route: measured at 116 KB gzip on the static pages (378 -> 262 KB) and
 * 76 KB on the landing page. Nothing visible breaks when someone re-adds a static
 * import, so the only defence is this test.
 *
 * It reads source files on purpose: the contract is about what is imported where,
 * and there is no runtime assertion that can see a bundler's chunking decision.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string): string => readFileSync(resolve(process.cwd(), path), 'utf8');

describe('root layout motion boundary', () => {
  const layout = read('app/layout.tsx');

  it('does not import sileo into the root layout', () => {
    // The Toaster lives behind LazyToaster.tsx. A static import here costs ~52 KB
    // gzip on every route, including the legal pages.
    expect(layout).not.toMatch(/^import .*from 'sileo'/m);
  });

  it('does not import the command palette into the root layout', () => {
    // The palette lives behind LazyCommandPalette.tsx. A static import here costs
    // motion's core chunk (~44 KB gzip) on every route.
    expect(layout).not.toMatch(/^import .*from '@\/shared\/ui\/CommandPalette'/m);
  });

  it('mounts both through their lazy wrappers', () => {
    expect(layout).toMatch(/from '@\/shared\/providers\/LazyToaster'/);
    expect(layout).toMatch(/from '@\/shared\/ui\/LazyCommandPalette'/);
    expect(layout).toMatch(/<LazyToaster/);
    expect(layout).toMatch(/<LazyCommandPalette/);
  });

  it('keeps the toast stylesheet static so the first toast is never unstyled', () => {
    expect(layout).toMatch(/import 'sileo\/styles\.css';/);
  });
});

describe('lazy wrappers', () => {
  it('LazyToaster loads sileo dynamically, client-only', () => {
    const source = read('src/shared/providers/LazyToaster.tsx');
    expect(source).toMatch(/^'use client';/);
    expect(source).toMatch(/dynamic\(/);
    expect(source).toMatch(/import\('sileo'\)/);
    expect(source).toMatch(/ssr:\s*false/);
    // A static import would defeat the whole point.
    expect(source).not.toMatch(/^import .*from 'sileo'/m);
  });

  it('LazyCommandPalette loads the palette dynamically, client-only', () => {
    const source = read('src/shared/ui/LazyCommandPalette.tsx');
    expect(source).toMatch(/^'use client';/);
    expect(source).toMatch(/import\('@\/shared\/ui\/CommandPalette'\)/);
    expect(source).toMatch(/ssr:\s*false/);
    expect(source).not.toMatch(/^import .*from '@\/shared\/ui\/CommandPalette'/m);
  });
});
