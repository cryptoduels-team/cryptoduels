/**
 * instrumentation.ts — Next.js instrumentation hook.
 *
 * TEMPORARILY DISABLED for Vercel 500 diagnosis.
 * If removing Sentry fixes the 500, the bug is in Sentry integration.
 */

export async function register() {
  console.log('[instrumentation] register() called — Sentry DISABLED for diagnosis');
}

