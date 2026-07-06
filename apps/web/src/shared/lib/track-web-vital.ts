/** Core Web Vitals tracking with Google 2026 threshold ratings. */

export type Rating = "good" | "needs-improvement" | "poor";

interface WebVitalMetric {
  name: string;
  value: number;
  id: string;
}

interface RatedMetric extends WebVitalMetric {
  rating: Rating;
}

type ThresholdMap = Record<string, { good: number; poor: number }>;

const DEFAULT_THRESHOLDS: ThresholdMap = Object.freeze({
  LCP: Object.freeze({ good: 2500, poor: 4000 }),
  INP: Object.freeze({ good: 200, poor: 500 }),
  CLS: Object.freeze({ good: 0.1, poor: 0.25 }),
});

export function rateWebVital(
  name: string,
  value: number,
  customThresholds?: ThresholdMap,
): Rating {
  const thresholds = customThresholds?.[name] ?? DEFAULT_THRESHOLDS[name];
  if (!thresholds) return "needs-improvement";
  if (value < thresholds.good) return "good";
  if (value >= thresholds.poor) return "poor";
  return "needs-improvement";
}

export function trackWebVital(
  metric: WebVitalMetric,
  callback?: (rated: RatedMetric) => void,
): void {
  const rating = rateWebVital(metric.name, metric.value);
  const rated: RatedMetric = { ...metric, rating };

  if (callback) callback(rated);

  console.error(
    JSON.stringify({
      event: "web-vital",
      name: rated.name,
      value: rated.value,
      rating: rated.rating,
      id: rated.id,
    }),
  );
}
