#!/usr/bin/env node
/**
 * Internal link gate for apps/web.
 *
 * A landing page shipped a "Documentación" link pointing at `/docs`, a route that
 * does not exist. The Next.js prefetch rules then probed it on every visit, so the
 * 404 showed up in production consoles and the link was dead on click. Nothing in
 * the repo compared internal hrefs against the actual route tree, and no workflow
 * ran the web suite, so it survived unseen.
 *
 * This gate derives the real route tree from the `page.tsx` and `route.ts` files
 * under apps/web/app, derives every internal href from the web sources, and fails
 * when a link has no route. External URLs, hashes and mailto are ignored by design.
 *
 * Exit codes: 0 every internal link resolves · 1 at least one does not.
 *
 * Usage: pnpm run check:internal-links
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
export const APP_DIR = 'apps/web/app';
export const SOURCE_DIRS = ['apps/web/app', 'apps/web/src'];
const SCANNED_EXTENSIONS = /\.(?:tsx|ts|jsx|js|mjs)$/;

/**
 * Turn a page/route file path into the URL path it serves.
 * Route groups `(name)` are URL-invisible; `index`-style roots map to `/`.
 * `[param]` and `[...rest]` segments become regex matchers in `compileRoute`.
 */
export function routeFromFile(relativePath) {
  const withoutRoot = relativePath.replace(/^apps\/web\/app/, '').replace(/\/$/, '');
  const withoutFile = withoutRoot.replace(/\/(?:page\.tsx|route\.ts)$/, '');
  const segments = withoutFile
    .split('/')
    .filter(Boolean)
    .filter((segment) => !(segment.startsWith('(') && segment.endsWith(')')));
  return `/${segments.join('/')}` || '/';
}

/** Recursively list files under `dir` (absolute), returned as repo-relative POSIX paths. */
export function listFiles(dir, prefix = '') {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const absolute = join(dir, entry);
    const nextPrefix = prefix ? `${prefix}/${entry}` : entry;
    if (statSync(absolute).isDirectory()) {
      out.push(...listFiles(absolute, nextPrefix));
    } else {
      out.push(nextPrefix);
    }
  }
  return out;
}

/** Every route served by the app, derived from the filesystem. */
export function collectRoutes(repoRoot = REPO_ROOT) {
  const appRoot = join(repoRoot, APP_DIR);
  return listFiles(appRoot, APP_DIR)
    .filter((file) => /\/(?:page\.tsx|route\.ts)$/.test(file))
    .map(routeFromFile)
    .sort();
}

/** Compile a derived route into a matcher so `[id]` / `[...rest]` links still resolve. */
export function compileRoute(route) {
  const pattern = route
    .split('/')
    .map((segment) => {
      if (/^\[\.\.\..+\]$/.test(segment)) return '.*';
      if (/^\[.+\]$/.test(segment)) return '[^/]+';
      return segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('/');
  return new RegExp(`^${pattern}$`);
}

/** Internal hrefs declared in a source file, normalised to a path (query/hash stripped). */
export function extractInternalHrefs(source) {
  const matches = source.matchAll(/\bhref\s*[:=]\s*['"]([^'"]+)['"]/g);
  const hrefs = [];
  for (const match of matches) {
    const raw = match[1];
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(raw)) continue; // external, protocol-relative, hash
    if (!raw.startsWith('/')) continue; // relative links are resolved by Next, not this gate
    const path = raw.split(/[?#]/)[0].replace(/\/$/, '') || '/';
    hrefs.push(path);
  }
  return [...new Set(hrefs)];
}

/** Broken internal links as `{ file, href }`, given the derived routes. Pure. */
export function findBrokenLinks(files, routes) {
  const matchers = routes.map(compileRoute);
  const broken = [];
  for (const { file, source } of files) {
    for (const href of extractInternalHrefs(source)) {
      if (!matchers.some((matcher) => matcher.test(href))) broken.push({ file, href });
    }
  }
  return broken;
}

function readSources(repoRoot) {
  const files = [];
  for (const dir of SOURCE_DIRS) {
    const absolute = join(repoRoot, dir);
    for (const file of listFiles(absolute, dir)) {
      if (!SCANNED_EXTENSIONS.test(file)) continue;
      if (/\.test\.tsx?$/.test(file)) continue; // fixtures may reference fake routes
      files.push({ file, source: readFileSync(join(repoRoot, file), 'utf8') });
    }
  }
  return files;
}

function main() {
  const routes = collectRoutes();
  const broken = findBrokenLinks(readSources(REPO_ROOT), routes);
  if (broken.length === 0) {
    process.stdout.write(`Internal links OK — ${routes.length} routes, every href resolves.\n`);
    return 0;
  }
  process.stderr.write(
    [
      `BROKEN internal links (${broken.length}):`,
      ...broken.map(({ file, href }) => `  - ${href}  (${file.replaceAll(sep, '/')})`),
      '',
      'Point each link at a real route, or drop it. External URLs are not checked.',
      '',
    ].join('\n'),
  );
  return 1;
}

const entryHref = process.argv[1] ? pathToFileURL(process.argv[1]).href : '';
if (import.meta.url === entryHref) {
  try {
    process.exit(main());
  } catch (err) {
    process.stderr.write(`check-internal-links: internal error — ${err?.message ?? err}\n`);
    process.exit(1);
  }
}
