'use client';

import * as Sentry from '@sentry/nextjs';
import { useMountEffect } from '@/shared/hooks/useMountEffect';

/**
 * Registers the Serwist service worker in production.
 *
 * @note On Vercel builds, @serwist/next is disabled because brace-expansion
 * (CJS) breaks Next.js 16's ESM bundler. Without Serwist wrapping the config,
 * public/sw.js is never generated, and attempting to register it causes a 404.
 * We skip registration when NEXT_PUBLIC_VERCEL is set (auto-injected by Vercel).
 */
export function ServiceWorkerProvider() {
  useMountEffect(() => {
    // Skip SW registration on Vercel deploys — sw.js is not generated there.
    // See next.config.ts comment for details on the @serwist/next CJS issue.
    if (process.env.NEXT_PUBLIC_VERCEL_ENV) return;

    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js').catch((err) => {
        console.error(
          JSON.stringify({
            action: 'sw_registration',
            error: err instanceof Error ? err.message : String(err),
            timestamp: Date.now(),
          }),
        );
        Sentry.captureException(err, { level: 'warning' });
      });
    }
  });

  return null;
}
