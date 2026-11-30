'use client';

import { usePathname } from 'next/navigation';
import { E2E } from '@/config/env';
import { useMountEffect } from '@/shared/hooks/useMountEffect';

type SpecRules = Record<string, unknown>;

/**
 * Inject speculation rules dynamically. Replaces the old Next.js
 * router.prefetch() (RSC payload only) with full browser-native prefetch +
 * prerender. Cleans up previous dynamic rules to avoid duplicates.
 *
 * @security HTMLScriptElement.supports guard — silent no-op on Firefox/Safari.
 */
function injectSpecRules(rules: SpecRules): void {
  if (!HTMLScriptElement.supports?.('speculationrules')) return;

  // Remove stale dynamic rules before adding new ones
  document
    .querySelectorAll<HTMLScriptElement>('script[type="speculationrules"][data-dynamic]')
    .forEach((el: HTMLScriptElement) => {
      el.remove();
    });

  const script = document.createElement('script');
  script.type = 'speculationrules';
  script.dataset.dynamic = 'true';
  script.textContent = JSON.stringify(rules);
  document.head.appendChild(script);
}

/**
 * Route-aware speculation rules.
 *
 * Key design principles:
 *  - `prerender` only for high-confidence next-page URLs (single target).
 *    Chrome limits moderate/conservative prerender to 2 concurrent (FIFO).
 *  - `prefetch` for second-tier URLs — cheaper, broader, safe.
 *  - Static broad prefetch in root layout covers any link the user hovers.
 *    Dynamic rules here ADD prerender for the most likely next navigation.
 */
const RULES: Record<string, SpecRules> = {
  '/': {
    prerender: [{ urls: ['/lobby'], eagerness: 'eager' }],
  },
  '/lobby': {
    prerender: [{ urls: ['/matchmaking'], eagerness: 'moderate' }],
    prefetch: [{ urls: ['/wallet', '/history'], eagerness: 'moderate' }],
  },
  '/matchmaking': {
    prefetch: [{ urls: ['/duel', '/lobby'], eagerness: 'moderate' }],
  },
  '/duel': {
    prefetch: [{ urls: ['/lobby', '/history'], eagerness: 'moderate' }],
  },
  '/wallet': {
    prefetch: [{ urls: ['/wallet/deposit', '/wallet/withdraw'], eagerness: 'moderate' }],
  },
};

/**
 * Prefetch and prerender routes the user is likely to visit next based on
 * the current page, using the native Speculation Rules API.
 * Runs once on mount — the rules persist in the document for the page's
 * lifetime (no dependency watching needed).
 *
 * Layering: static rules (root layout) + dynamic rules (this hook) =
 *   broad prefetch for ALL links + targeted prerender for next-page URLs.
 *   The browser merges multiple <script type="speculationrules"> blocks.
 */
export function useRoutePrefetch(): void {
  const pathname = usePathname();

  useMountEffect(() => {
    // E2E harness: Chrome's prerender targets are invisible to both
    // Playwright's context.pages() and per-page CDP sessions (playwright-core
    // detaches non-iframe/worker targets; see ws-interceptor.ts docblock). A
    // prerendered /matchmaking opens its own WS, re-authenticates against the
    // worker, and sends queue:join from a socket the test cannot observe —
    // the exact blind spot that cost the lobby-one-button e2e five
    // instrumented runs (engram tech-debt/ws-delivery-resilience). Speculation
    // rules remain ON in production; tests run without them.
    if (E2E) return;
    const rules = RULES[pathname];
    if (rules) injectSpecRules(rules);
  });
}
