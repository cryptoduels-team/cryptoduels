import * as Sentry from '@sentry/nextjs';

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN || undefined;

if (!dsn && process.env.NODE_ENV === 'production') {
  console.error(
    '[Sentry] NEXT_PUBLIC_SENTRY_DSN is not set — error tracking disabled in production.',
  );
}

Sentry.init({
  dsn,
  enabled: process.env.NODE_ENV === 'production',
  tracesSampleRate: 0.1,
  enableLogs: true,
});
