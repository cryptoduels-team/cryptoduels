'use client';

import { useMountEffect } from '@/shared/hooks/useMountEffect';

export function ServiceWorkerProvider() {
  useMountEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js');
    }
  });

  return null;
}
