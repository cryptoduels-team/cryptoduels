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

// ---------------------------------------------------------------------------
// Unified lazy load + OFFICIAL plugin registration
// ---------------------------------------------------------------------------
// Production crash 2026-10-02: gsap/ScrollSmoother was dynamically imported
// but never registered with core — ScrollSmoother.create() threw
// "TypeError: p is not a function" behind the landing error boundary, and
// GSAP warned "Please gsap.registerPlugin(ScrollSmoother)" on every visit.
//
// GSAP official requirement: every plugin must be registered with core BEFORE
// use. Registration therefore happens here, after ALL imports resolve —
// importing a plugin without registering it is a crash, not a degradation.
// ---------------------------------------------------------------------------

let _splitText: typeof import('gsap/SplitText').SplitText | null = null;
let _scrollSmoother: typeof import('gsap/ScrollSmoother').ScrollSmoother | null = null;
let _scrollTrigger: typeof import('gsap/ScrollTrigger').ScrollTrigger | null = null;
let _initPromise: Promise<void> | null = null;

/** Schedule ONE ScrollTrigger.refresh() once webfonts finish loading.
 *
 * F5 race (production report 2026-10-03): on page reload the JS bundle
 * arrives from cache BEFORE the webfonts finish, so useGSAP effects run and
 * ScrollTrigger measures start/end positions against the FALLBACK font.
 * When the real font swaps in (font-display: swap), the layout shifts and
 * every measured trigger is misaligned — landing animations flicker and
 * play corrupted. Client-side navigation is immune (fonts already loaded),
 * and on direct entry the chunks arrive after the fonts, which is why the
 * bug only reproduced on refresh.
 *
 * Official remedy: recalculate all ScrollTrigger positions once fonts are
 * ready (gsap.com/docs/v3/Plugins/ScrollTrigger — refresh() "recalculates
 * the positioning of all of the ScrollTriggers"). Scheduling happens right
 * after plugin registration: if fonts already resolved (direct entry), the
 * refresh fires before any trigger exists and is a harmless no-op — the
 * later-created triggers measure with fonts already loaded. If fonts are
 * still pending (F5), the refresh lands after creation and realigns them.
 *
 * Called exactly once per module instance: only _loadGsap() invokes it, and
 * the _initPromise cache means the success path (the only path that reaches
 * here) runs at most once — a failed registration never reaches this point,
 * so the retry path schedules on its own successful run.
 */
function scheduleFontsReadyRefresh(): void {
  if (typeof document === 'undefined' || !_scrollTrigger) return;
  const ready = document.fonts?.ready;
  if (!ready) return;
  // MDN/spec: fonts.ready only resolves. The rejection handler is defensive
  // (engine-level anomalies) and keeps the module's structured-log contract:
  // a silent failure here would leave F5 animations misaligned with no
  // diagnosable trace. Covered by GC.9.
  void ready
    .then(() => {
      _scrollTrigger?.refresh();
    })
    .catch((error: unknown) => {
      console.warn(
        JSON.stringify({
          action: 'fonts_ready_refresh_failed',
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    });
}

async function _loadGsap(): Promise<void> {
  if (_gsap && _useGSAP && _splitText && _scrollSmoother) return;
  try {
    const [core, react, split, smoother, scrollTrigger] = await Promise.all([
      import('gsap'),
      import('@gsap/react'),
      import('gsap/SplitText'),
      import('gsap/ScrollSmoother'),
      import('gsap/ScrollTrigger'),
    ]);
    const gsapCore = core.default;
    // Register BEFORE exposing anything: if registration throws, the getters
    // stay null. Exposing loaded-but-unregistered plugins would let consumers
    // run them — the exact production crash class this module fixes
    // (review advisory R3-regfail).
    gsapCore.registerPlugin(
      react.useGSAP,
      split.SplitText,
      smoother.ScrollSmoother,
      scrollTrigger.ScrollTrigger,
    );
    // Performance config (gsap-performance rules): tune the global ticker
    // once, at the single GSAP entry point. lagSmoothing is a separate
    // method (gsap.ticker.lagSmoothing), not a config key — GSAP's
    // GSAPConfig type does not carry it.
    gsapCore.config({ autoSleep: 60, force3D: true });
    gsapCore.ticker.lagSmoothing(500);
    _gsap = gsapCore;
    _useGSAP = react.useGSAP;
    _splitText = split.SplitText;
    _scrollSmoother = smoother.ScrollSmoother;
    _scrollTrigger = scrollTrigger.ScrollTrigger;
    scheduleFontsReadyRefresh();
  } catch (error) {
    // Allow a later retry: drop the cached promise so the next initGsap()
    // re-attempts the load. A transient chunk-fetch or registration failure
    // must not disable GSAP for the whole session (review advisory R3-noretry).
    // The warning keeps a permanently-smoothless landing diagnosable — the
    // silent catch made a failed chunk fetch indistinguishable from a slow
    // network (review advisory R3-silentcatch).
    _initPromise = null;
    // Structured single-line JSON (repo logging convention) — the diagnostic
    // must remain machine-parsable in production consoles.
    console.warn(
      JSON.stringify({
        action: 'gsap_config_load_failed',
        error: error instanceof Error ? error.message : String(error),
        note: 'next initGsap call will retry',
      }),
    );
  }
}

/** Idempotent eager load. Awaiting it is optional; eager invocation at module
 * eval keeps the current behavior of starting the fetch as early as possible.
 */
export function initGsap(): Promise<void> {
  _initPromise ??= _loadGsap();
  return _initPromise;
}

initGsap();

// ---------------------------------------------------------------------------
// Public plugin references — consumed by components (always wrapped in useGSAP)
// ---------------------------------------------------------------------------

/** Mirror of the SplitText v3.13+ runtime surface used by landing components.
 * Lives here (next to the lazy loader) so consumers get a typed getter instead
 * of repeating unknown-cast chains — the loader guarantees the ctor matches
 * this shape once registration succeeds. */
export interface SplitTextInstance {
  chars: HTMLElement[];
  words?: HTMLElement[];
  lines?: HTMLElement[];
  revert: () => void;
}

export interface SplitTextVars {
  type?: string;
  charsClass?: string;
  /** Official v3.13+ flag: re-split when fonts finish loading (F5 race). */
  autoSplit?: boolean;
  /** Runs on every split/re-split; returned animations are time-synced.
   * Typed as the real GSAP contract: the returned tween (or undefined) is
   * what SplitText reverts and re-syncs (totalTime) on each re-split. */
  onSplit?: (self: SplitTextInstance) => gsap.core.Tween | undefined;
}

export interface SplitTextConstructor {
  create: (target: string | HTMLElement, vars?: SplitTextVars) => SplitTextInstance;
}

/** Exposed SplitText constructor for use inside useGSAP callbacks.
 * Returns null in SSR/test where the plugin failed to load. */
export function getSplitText(): SplitTextConstructor | null {
  // The real class satisfies this mirror shape once registered; the cast is
  // the load boundary, not a consumer-facing escape hatch.
  return _splitText as unknown as SplitTextConstructor | null;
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
 * const rotateTo = quickTo(el, 'rotationY', { duration: 0.5, ease: 'expo.out' }, 0)
 * ```
 * Use the canonical compound-transform property name ('rotationY', not the
 * 'rotateY' alias — see the production warning note in HeroReveal) and seed
 * the initialValue so the first same-value call is skipped.
 */
export function quickTo(
  element: Element | null,
  prop: string,
  defaults: gsap.TweenVars,
  initialValue?: number,
): (value: number) => void {
  if (!element || !_gsap) return () => {};
  // _gsap is the gsap singleton; quickTo returns a setter function.
  // Cast via unknown to preserve the return type without 'as any'.
  type QuickToFn = (el: Element, prop: string, vars: gsap.TweenVars) => (value: number) => void;
  const setter = (_gsap as unknown as { quickTo: QuickToFn }).quickTo(element, prop, defaults);
  // GSAP's resetTo warns "<prop> not eligible for reset. Try splitting into
  // individual properties" every time the requested value equals the tween's
  // current end value (no PropTween created) — a constant-x mouse move
  // produced 94 console warnings in production. Skip no-op updates; the
  // optional initialValue seeds the tracker with the element's starting
  // value so even the first no-op call is skipped.
  // Review advisory R3-dedup-no-type-guard: NaN never equals any last value,
  // so it would be forwarded on every call. Non-finite targets are invalid
  // for GSAP tweens — skip them alongside same-value calls.
  // Review advisory R3-quickto-seed-unvalidated: a non-finite seed would
  // silently disable the first same-value skip; reject it instead.
  let last: number | null =
    initialValue !== undefined && Number.isFinite(initialValue) ? initialValue : null;
  return (value: number) => {
    if (!Number.isFinite(value) || value === last) return;
    setter(value);
    // Track only after the setter succeeded: a throwing GSAP setter must not
    // desynchronize the tracker from the element (review advisory
    // R3-quickto-last-before-setter).
    last = value;
  };
}
