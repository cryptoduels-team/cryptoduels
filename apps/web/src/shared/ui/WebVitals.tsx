'use client';

import { useReportWebVitals } from 'next/web-vitals';

export function WebVitals() {
  useReportWebVitals((metric) => {
    // metric.name: 'LCP' | 'INP' | 'CLS' | 'FCP' | 'TTFB'
    // metric.rating: 'good' | 'needs-improvement' | 'poor'
    if (process.env.NODE_ENV === 'production') {
      // Structured log for analytics backends
      console.info(
        JSON.stringify({
          event: 'web-vital',
          name: metric.name,
          value: metric.value,
          rating: metric.rating,
          id: metric.id,
        }),
      );
    }
  });

  return null;
}
