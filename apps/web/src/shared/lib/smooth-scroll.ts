const DEFAULT_DURATION_MS = 600;

export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

export function smoothScrollToTop(durationMs: number = DEFAULT_DURATION_MS): void {
  if (typeof window === 'undefined') return;
  const start = window.scrollY;
  if (start === 0) return;

  const startTime = performance.now();
  const step = (now: number) => {
    const progress = Math.min((now - startTime) / durationMs, 1);
    window.scrollTo(0, start * (1 - easeInOutCubic(progress)));
    if (progress < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
