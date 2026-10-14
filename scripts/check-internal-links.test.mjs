/**
 * Tests for scripts/check-internal-links.mjs.
 *
 * Same pattern as check-file-size.test.mjs / check-abi-parity.test.ts: node:test
 * with assert/strict over the pure decision layer, plus one integration check
 * against the real apps/web route tree (which is what makes the gate trustworthy:
 * it is the tree, not a hand-kept list, that decides).
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  collectRoutes,
  compileRoute,
  extractInternalHrefs,
  findBrokenLinks,
  routeFromFile,
} from './check-internal-links.mjs';

describe('check-internal-links — routeFromFile', () => {
  it('maps the app root to /', () => {
    assert.equal(routeFromFile('apps/web/app/page.tsx'), '/');
  });

  it('drops route groups, which are invisible in the URL', () => {
    assert.equal(routeFromFile('apps/web/app/(app)/lobby/page.tsx'), '/lobby');
    assert.equal(routeFromFile('apps/web/app/(matchmaking)/duel/page.tsx'), '/duel');
  });

  it('keeps nested segments', () => {
    assert.equal(routeFromFile('apps/web/app/(app)/wallet/withdraw/page.tsx'), '/wallet/withdraw');
  });

  it('maps route handlers (route.ts) as well as pages', () => {
    assert.equal(routeFromFile('apps/web/app/api/healthcheck/route.ts'), '/api/healthcheck');
  });

  it('keeps dynamic segments verbatim for the matcher', () => {
    assert.equal(
      routeFromFile('apps/web/app/(app)/wallet/[address]/page.tsx'),
      '/wallet/[address]',
    );
  });
});

describe('check-internal-links — compileRoute', () => {
  it('matches exact routes only', () => {
    assert.ok(compileRoute('/lobby').test('/lobby'));
    assert.ok(!compileRoute('/lobby').test('/lobbys'));
    assert.ok(!compileRoute('/lobby').test('/lobby/extra'));
  });

  it('matches a single dynamic segment', () => {
    assert.ok(compileRoute('/wallet/[address]').test('/wallet/0xabc'));
    assert.ok(!compileRoute('/wallet/[address]').test('/wallet/0xabc/extra'));
  });

  it('matches a catch-all segment', () => {
    assert.ok(compileRoute('/docs/[...slug]').test('/docs/a/b/c'));
  });

  it('treats regex metacharacters in a literal segment literally', () => {
    assert.ok(compileRoute('/~offline').test('/~offline'));
  });
});

describe('check-internal-links — extractInternalHrefs', () => {
  it('finds JSX and object-literal hrefs', () => {
    const source = `<Link href="/lobby" />;\nconst x = { href: '/wallet' };`;
    assert.deepEqual(extractInternalHrefs(source), ['/lobby', '/wallet']);
  });

  it('ignores external, protocol-relative, mailto and hash hrefs', () => {
    const source = [
      `href="https://example.com/docs"`,
      `href="//cdn.example.com/x"`,
      `href="mailto:hi@example.com"`,
      `href="#main-content"`,
      `href="/privacy"`,
    ].join('\n');
    assert.deepEqual(extractInternalHrefs(source), ['/privacy']);
  });

  it('strips query strings and fragments', () => {
    assert.deepEqual(extractInternalHrefs(`href="/lobby?game=0#x"`), ['/lobby']);
  });

  it('normalises a trailing slash and de-duplicates', () => {
    assert.deepEqual(extractInternalHrefs(`href="/lobby/" href="/lobby"`), ['/lobby']);
  });

  it('ignores relative links, which Next resolves itself', () => {
    assert.deepEqual(extractInternalHrefs(`href="./terms" href="terms"`), []);
  });

  it('does not mistake speculation-rule attributes for hrefs', () => {
    const source = `{ href_matches: '/*' }, { not: { href_matches: '/api/*' } }`;
    assert.deepEqual(extractInternalHrefs(source), []);
  });
});

describe('check-internal-links — findBrokenLinks', () => {
  const routes = ['/', '/lobby', '/wallet/[address]', '/api/healthcheck'];

  it('flags a link with no route (the /docs defect)', () => {
    const broken = findBrokenLinks([{ file: 'a.tsx', source: `href="/docs"` }], routes);
    assert.deepEqual(broken, [{ file: 'a.tsx', href: '/docs' }]);
  });

  it('accepts real routes, the root and dynamic matches', () => {
    const linked = [`href="/"`, `href="/lobby"`, `href="/wallet/0xabc"`, `href="/api/healthcheck"`];
    assert.deepEqual(findBrokenLinks([{ file: 'a.tsx', source: linked.join('\n') }], routes), []);
  });

  it('ignores external links entirely', () => {
    const broken = findBrokenLinks(
      [{ file: 'a.tsx', source: `href="https://github.com/cryptoduels-team/cryptoduels"` }],
      routes,
    );
    assert.deepEqual(broken, []);
  });

  it('reports each broken link with its owning file', () => {
    const broken = findBrokenLinks(
      [
        { file: 'one.tsx', source: `href="/nope"` },
        { file: 'two.tsx', source: `href="/also-nope"` },
      ],
      routes,
    );
    assert.deepEqual(broken, [
      { file: 'one.tsx', href: '/nope' },
      { file: 'two.tsx', href: '/also-nope' },
    ]);
  });
});

describe('check-internal-links — real route tree', () => {
  const routes = collectRoutes();

  it('derives a plausible route tree from the app directory', () => {
    assert.ok(routes.length >= 10, `only ${routes.length} routes found`);
    assert.ok(routes.includes('/'), 'the root route must be derived');
    assert.ok(routes.includes('/lobby'));
    assert.ok(routes.includes('/privacy'));
  });

  it('does not invent a /docs route (the link that shipped broken)', () => {
    assert.ok(!routes.includes('/docs'));
  });

  it('derives route groups away: no derived path contains parentheses', () => {
    for (const route of routes) {
      assert.ok(!route.includes('('), `route group leaked into ${route}`);
    }
  });
});
