import * as Sentry from '@sentry/nextjs';

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN || undefined;

if (!dsn && process.env.NODE_ENV === 'production') {
  console.error(
    '[Sentry] NEXT_PUBLIC_SENTRY_DSN is not set — error tracking disabled in production.',
  );
}

Sentry.init({
  dsn,
  // Only enable when DSN is configured — init with enabled:true + dsn:undefined
  // can cause errors in Sentry internals (replay, enableLogs) on Vercel serverless.
  enabled: !!dsn && process.env.NODE_ENV === 'production',
  tracesSampleRate: 0.1,

  // Session Replay: only capture on errors (GDPR-compliant — no passive recording)
  replaysSessionSampleRate: 0,
  replaysOnErrorSampleRate: 1.0,

  integrations: dsn
    ? [
        Sentry.replayIntegration({
          maskAllText: true,
          maskAllInputs: true,
          blockAllMedia: true,
        }),
      ]
    : [],

  enableLogs: !!dsn,

  ignoreErrors: [
    'ResizeObserver loop',
    'AbortError',
    'ChunkLoadError',
    /Loading chunk .* failed/,
    'Network request failed',
    'Load failed',
  ],
});
