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

// Skip SW registration on Vercel deploys — sw.js is not generated there.
// See next.config.ts comment for details on the @serwist/next CJS issue.
const serwistDisabled =
  process.env.NEXT_PUBLIC_VERCEL_ENV !== undefined || process.env.NODE_ENV === 'development';

export function ServiceWorkerProvider() {
  return <SerwistProvider swUrl="/sw.js" disable={serwistDisabled} />;
}
