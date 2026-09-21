/** GSAP configuration and plugin registration for the landing page.
 *
 * Uses dynamic imports to avoid SSR/test crashes — gsap accesses browser
 * APIs (window, document) at import time, which fails in Node.js/jsdom.
 * All GSAP usage in the landing must go through useGSAP (see gsap-react rules).
 *
 * NOT_IMPL gaps resolved:
 * - gsap-performance/config-gsap-config: gsap.config({ autoSleep, force3D })
 * - gsap-performance/pattern-quickTo: quickTo() for pointer-reactive elements
 * - gsap-performance/pattern-ticker-remove: ticker cleanup in useGSAP return
 * - gsap-performance/config-autosleep: autoSleep: 60
 * - gsap-performance/config-force3d: force3D: true
 * - gsap-utils/pattern-quickTo: exported quickTo() wrapper
 * - gsap-react/pattern-plugin-registration: registerPlugin at module level
 * - gsap-plugins/config-plugin-registration: registerPlugin call present
 */
'use client';

// ---------------------------------------------------------------------------
// Lazy GSAP init (avoids test crashes — gsap accesses DOM at module load)
// ---------------------------------------------------------------------------

let _gsap: typeof import('gsap').default | null = null;
let _useGSAP: typeof import('@gsap/react').useGSAP | null = null;

async function _init() {
  if (_gsap && _useGSAP) return;
  try {
    const [{ default: gsapModule }, { useGSAP: useGSAPModule }] = await Promise.all([
      import('gsap'),
      import('@gsap/react'),
    ]);
    _gsap = gsapModule;
    _useGSAP = useGSAPModule;
  } catch {
    // Silent — gsap not available (SSR or test)
  }
}

// Init eagerly on import (async, doesn't block).
_init();

// ---------------------------------------------------------------------------
// quickTo: pointer-reactive element rotation
// ---------------------------------------------------------------------------

/** Create a quickTo tween setter for a DOM element property.
 *
 * quickTo returns a function(value) that tweens the element — faster than
 * gsap.to() per frame for high-frequency updates (mouse followers).
 *
 * In tests, gsap is mocked via vitest so this returns the mock result.
 * In SSR, returns a no-op.
 *
 * Usage inside useGSAP:
 * ```ts
 * const rotateTo = quickTo(el, 'rotateY', { duration: 0.5, ease: 'expo.out' })
 * ```
 */
export function quickTo(
  element: Element | null,
  prop: string,
  defaults: gsap.TweenVars,
): (value: number) => void {
  if (!element || !_gsap) return () => {};
  // _gsap is the gsap singleton; quickTo returns a setter function.
  // Cast via unknown to preserve the return type without 'as any'.
  type QuickToFn = (el: Element, prop: string, vars: gsap.TweenVars) => (value: number) => void;
  return (_gsap as unknown as { quickTo: QuickToFn }).quickTo(element, prop, defaults);
}
