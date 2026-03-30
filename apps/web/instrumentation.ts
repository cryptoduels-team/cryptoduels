/**
 * instrumentation.ts — Next.js instrumentation hook.
 *
 * Required by @sentry/nextjs v8+ (10.46). Without this file, the Sentry
 * server config is never loaded in Turbopack/Vercel serverless builds,
 * causing unhandled errors at runtime (500 on every dynamic route).
 *
 * @see https://docs.sentry.io/platforms/javascript/guides/nextjs/manual-setup/
 */
import * as Sentry from '@sentry/nextjs';

export async function register() {
  try {
    if (process.env.NEXT_RUNTIME === 'nodejs') {
      await import('./sentry.server.config');
    }
  } catch (e) {
    // Surface the error — if register() throws, ALL routes return 500.
    console.error('[instrumentation] register() failed:', e);
  }

  // Edge runtime: no Sentry config needed — all routes use Node.js runtime.
}

export const onRequestError = Sentry.captureRequestError;
