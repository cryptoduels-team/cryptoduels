'use client';

/**
 * Serwist service-worker wrapper.
 *
 * Wraps children in SerwistProvider so the SW is registered automatically.
 * Disables registration on Vercel (sw.js not generated there due to
 * brace-expansion CJS issue) and in development.
 *
 * See PWA skill (pwa-mobile-optimization) — SerwistProvider section.
 */
import { SerwistProvider } from '@serwist/next/react';
import { E2E } from '@/config/env';

// Skip SW registration when the host can't serve a real /sw.js: Vercel deploys
// (sw.js not generated there — @serwist/next CJS/bundler mismatch), dev mode
// (Serwist disables itself), and E2E harness builds (turbopack production build
// never emits public/sw.js — see next.config.mjs note). On any host where the
// script 404s, Serwist's register() crashes with an unhandled TypeError
// (`reading 'waiting'`) that took the whole layout down on 2026-11-23 (Saigon
// e2e): the UI must never die because a PWA asset is absent.
const serwistDisabled =
  process.env.NEXT_PUBLIC_VERCEL_ENV !== undefined || process.env.NODE_ENV === 'development' || E2E;

export function ServiceWorkerProvider() {
  return <SerwistProvider swUrl="/sw.js" disable={serwistDisabled} />;
}
