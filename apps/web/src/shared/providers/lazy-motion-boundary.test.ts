/**
 * The client-boundary pin — a regression pin with a measured failure mode.
 *
 * Two decisions are pinned here, and neither has a runtime assertion that can see
 * them, because both are about *where modules are imported* and therefore about
 * what the bundler ships:
 *
 * 1. `app/layout.tsx` must contain NO client component. One provider, one
 *    analytics tag, one toast container there puts React's hydration runtime and
 *    its module graph on every route, including the five static pages. Measured
 *    2026-11-08: 263 KB gzip per static page with them, 126 KB less without.
 *    Everything interactive lives in `app/(interactive)/layout.tsx`.
 * 2. The two heaviest client children of that boundary — `sileo` (which imports
 *    the FULL `motion` component) and the command palette — mount through
 *    `next/dynamic`, so their chunk arrives on first use instead of with the page.
 *    A static import costs 52 KB and 44 KB gzip respectively.
 *
 * Re-adding any of them breaks nothing visible: it just costs bytes. That is
 * exactly why this file reads source instead of behaviour.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string): string => readFileSync(resolve(process.cwd(), path), 'utf8');

describe('root layout holds no client component', () => {
  const layout = read('app/layout.tsx');

  it('is a server component', () => {
    expect(layout).not.toMatch(/^'use client';/m);
  });

  it('imports none of the client providers', () => {
    // Each of these is a client component; any one of them re-hydrates the tree
    // for every route in the app.
    for (const specifier of [
      '@/shared/providers/TrustedTypesProvider',
      '@/shared/providers/MotionFeaturesProvider',
      '@/shared/providers/QueryProvider',
      '@/shared/providers/ServiceWorkerProvider',
      '@/shared/providers/LazyToaster',
      '@/shared/ui/LazyCommandPalette',
      '@/shared/ui/WebVitals',
      '@vercel/analytics',
      '@vercel/speed-insights',
      'agentation',
    ]) {
      expect(layout, `${specifier} belongs in app/(interactive)/layout.tsx`).not.toContain(
        specifier,
      );
    }
  });

  it('imports sileo, or its stylesheet, nowhere', () => {
    // The stylesheet moved with the container: a page with no toasts needs neither.
    expect(layout).not.toMatch(/^import .*from 'sileo'/m);
    expect(layout).not.toMatch(/sileo\/styles\.css/);
  });

  it('keeps the document shell, fonts and JSON-LD on the server', () => {
    expect(layout).toMatch(/<html/);
    expect(layout).toMatch(/--font-display/);
    expect(layout).toMatch(/application\/ld\+json/);
  });
});

describe('the interactive boundary', () => {
  const layout = read('app/(interactive)/layout.tsx');

  it('mounts the heavy children through their lazy wrappers', () => {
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
