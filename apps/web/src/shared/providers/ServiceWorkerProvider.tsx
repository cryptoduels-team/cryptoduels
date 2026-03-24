'use client';

import { useMountEffect } from '@/shared/hooks/useMountEffect';

export function ServiceWorkerProvider() {
  useMountEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js').catch((err) => {
        console.error('[ServiceWorker] Registration failed:', err);
        // TODO: Sentry.captureException(err, { level: 'warning' });
      });
    }
  });

  return null;
}
