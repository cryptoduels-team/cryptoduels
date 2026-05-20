/**
 * E2E integration-mode discriminator.
 *
 * Isolated from the heavy `wagmi.ts` config module (which pulls
 * viem/wagmi/tanto-widget) so tests can re-import it cheaply. Re-importing the
 * full wagmi graph per test under full-suite transform contention exceeded the
 * 5s test timeout (engram #1755 — IS-1 flaked, then failed deterministically).
 *
 * Activated by EITHER:
 *  - `NEXT_PUBLIC_INTEGRATION_MODE === 'true'` (canonical, set by
 *    `scripts/e2e-integration/start-frontend.{mjs,saigon.mjs}` for both hardhat
 *    and Saigon E2E runs), or
 *  - `NEXT_PUBLIC_CHAIN_ID === '31337'` (legacy fallback — pre-existing hardhat
 *    specs only set chainId, no INTEGRATION_MODE).
 *
 * Both are string-literal `process.env` comparisons so Next.js inlines them at
 * build time; production scope-hoisting + terser fold `IS_INTEGRATION` to a
 * literal and dead-code-eliminate `createIntegrationConfig` from production
 * bundles where neither env var is set. (Verify on the next production build —
 * the build step is not run locally.)
 *
 * @security The previous fallback via `window.__CRYPTODUELS_INTEGRATION__` was
 * removed (engram #1619): a writable window flag created an unnecessary XSS
 * surface and prevented dead-code elimination.
 */
export const IS_INTEGRATION =
  process.env.NEXT_PUBLIC_INTEGRATION_MODE === 'true' ||
  process.env.NEXT_PUBLIC_CHAIN_ID === '31337';
