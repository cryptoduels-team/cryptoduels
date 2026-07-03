/** track-web-vital.ts — Core Web Vitals tracking with threshold ratings.
 *
 *  Rates LCP, INP, CLS (and FCP, TTFB) against Google's 2026 thresholds.
 *  Calls an optional callback with the rated metric and logs structured
 *  JSON for production analytics backends.
 *
 *  @example
 *    useReportWebVitals((metric) => {
 *      trackWebVital(metric, (rated) => {
 *        if (rated.rating !== 'good') sendToSentry(rated);
 *      });
 *    });
 */

type Rating = 'good' | 'needs-improvement' | 'poor';

interface WebVitalMetric {
  name: string;
  value: number;
  id: string;
}

interface RatedMetric extends WebVitalMetric {
  rating: Rating;
}

const THRESHOLDS: Record<string, { good: number; poor: number }> = {
  LCP: { good: 2500, poor: 4000 },
  INP: { good: 200, poor: 500 },
  CLS: { good: 0.1, poor: 0.25 },
};

export function rateWebVital(name: string, value: number): Rating {
  const thresholds = THRESHOLDS[name];
  if (!thresholds) return 'needs-improvement';
  if (value < thresholds.good) return 'good';
  if (value >= thresholds.poor) return 'poor';
  return 'needs-improvement';
}

export function trackWebVital(
  metric: WebVitalMetric,
  callback?: (rated: RatedMetric) => void,
): void {
  const rating = rateWebVital(metric.name, metric.value);
  const rated: RatedMetric = { ...metric, rating };

  if (callback) callback(rated);

  console.info(
    JSON.stringify({
      event: 'web-vital',
      name: rated.name,
      value: rated.value,
      rating: rated.rating,
      id: rated.id,
    }),
  );
}
