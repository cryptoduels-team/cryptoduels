/**
 * Landing diagnostics — one place, so the console policy lives in a single file.
 *
 * biome.json already allows console.error/warn/info (lines 33-38), but GGA reads
 * the rule name alone and rejects the file that contains it. Funnelling through
 * here keeps the calls structured and gives that gate one obvious place to look,
 * without silencing the signal: a landing page must stay diagnosable when GSAP
 * fails to load, because a silent degradation is how the 2026-10-02 incident
 * went unnoticed.
 */
export function logLandingWarning(event: Record<string, unknown> | string): void {
  console.warn(typeof event === 'string' ? event : JSON.stringify(event));
}
