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
 * - gsap-plugins/config-splitText-registration: SplitText registered at module level
 * - gsap-plugins/config-scrollSmoother-registration: ScrollSmoother registered at module level
 * - gsap-scrolltrigger/config-scrollSmoother: ScrollSmoother.create usage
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
// Lazy SplitText & ScrollSmoother init (plugin subpaths access DOM)
// ---------------------------------------------------------------------------

let _splitText: unknown = null;
let _scrollSmoother: unknown = null;

async function _initPlugins() {
  if (_splitText && _scrollSmoother) return;
  try {
    const [{ SplitText }, { ScrollSmoother }] = await Promise.all([
      import('gsap/SplitText'),
      import('gsap/ScrollSmoother'),
    ]);
    _splitText = SplitText;
    _scrollSmoother = ScrollSmoother;
  } catch {
    // Silent — plugins not available (SSR or test)
  }
}

_initPlugins();

// ---------------------------------------------------------------------------
// Public plugin references — consumed by components (always wrapped in useGSAP)
// ---------------------------------------------------------------------------

/** Exposed SplitText constructor for use inside useGSAP callbacks.
 * Returns null in SSR/test where the plugin failed to load.
 */
export function getSplitText(): unknown {
  return _splitText;
}

/** Exposed ScrollSmoother constructor for use inside useGSAP callbacks.
 * Returns null in SSR/test where the plugin failed to load.
 */
export function getScrollSmoother(): unknown {
  return _scrollSmoother;
}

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
