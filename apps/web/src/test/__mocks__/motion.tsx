/**
 * Global motion/react mock — applied via `resolve.alias` in `vitest.config.ts`.
 *
 * Replaces three duplicated mock blocks that used to live in:
 *   - games/higher-lower/NumberVisual.test.tsx
 *   - games/coin-flip/CoinFlipChoice.test.tsx
 *   - shared/providers/MotionFeaturesProvider.test.tsx
 *
 * Design contract:
 *
 * 1. **Render passthrough** — motion components (`m.div`, `m.span`, ...) render
 *    plain DOM elements. Motion-only props are stripped to avoid React DOM
 *    warnings (`animate`, `initial`, etc.).
 *
 * 2. **`style` is preserved** — CoinFlipChoice tests rely on inline `style`
 *    making it through. NumberVisual tests don't care either way, so keeping
 *    it costs nothing and avoids drift.
 *
 * 3. **`LazyMotion` / `MotionConfig` expose observable data-attributes** —
 *    MotionFeaturesProvider asserts on `data-testid`, `data-strict`,
 *    `data-features-kind`, `data-reduced-motion`. The mock surfaces these so
 *    those tests remain assertable without their own local mock.
 *
 * 4. **`domMax` has a stable reference** — `motion-features.test.ts` does
 *    `expect(features).toBe(domMax)`. Because `motion-features.ts` re-exports
 *    `domMax` from this same alias target, both imports resolve to the same
 *    module instance and `toBe` holds.
 *
 * 5. **No animation timing logic** — tests assert behavior via visible text /
 *    role / data-attributes, never via animation frames. The mock collapses
 *    `AnimatePresence` to a Fragment so exit transitions are instantaneous.
 *
 * To extend: add new symbols here only when a real test (or production
 * component imported by a test) needs them. Avoid eager export bloat.
 */
import * as React from 'react';
import { vi } from 'vitest';

const MOTION_ONLY_PROPS = new Set([
  'animate',
  'initial',
  'exit',
  'transition',
  'variants',
  'whileHover',
  'whileTap',
  'whileFocus',
  'whileInView',
  'whileDrag',
  'layout',
  'layoutId',
  'drag',
  'dragConstraints',
  'dragElastic',
  'dragTransition',
  'onAnimationStart',
  'onAnimationComplete',
  'onAnimationEnd',
  'onUpdate',
  'viewport',
  'custom',
]);

function stripMotionProps(props: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key in props) {
    if (!MOTION_ONLY_PROPS.has(key)) out[key] = props[key];
  }
  return out;
}

// Shared proxy: `m.div`, `m.span`, etc. → forwards children + non-motion props
// to a plain DOM element of the same tag name. `ref` is passed through as a
// React 19 prop (no forwardRef needed — deprecated in 19, removed in future).
const motionProxy = new Proxy({} as Record<string, unknown>, {
  get(_target, prop) {
    if (typeof prop !== 'string') return undefined;
    // biome-ignore lint/suspicious/noExplicitAny: motion props are pass-through; a precise type would re-declare every DOM attribute the proxy forwards, and the values are read at runtime.
    return ({ children, ref, ...rest }: any) => {
      const Tag = prop as keyof React.JSX.IntrinsicElements;
      return React.createElement(Tag, { ...stripMotionProps(rest), ref }, children);
    };
  },
});

export const m = motionProxy;
export const motion = motionProxy;

export const AnimatePresence = ({ children }: { children: React.ReactNode }) =>
  React.createElement(React.Fragment, null, children);

export const LazyMotion = ({
  children,
  features,
  strict,
}: {
  children: React.ReactNode;
  features: unknown;
  strict?: boolean;
}) =>
  React.createElement(
    'div',
    {
      'data-testid': 'lazy-motion',
      'data-strict': String(strict ?? false),
      'data-features-kind': typeof features,
    },
    children,
  );

export const MotionConfig = ({
  children,
  reducedMotion,
}: {
  children: React.ReactNode;
  reducedMotion?: string;
}) =>
  React.createElement(
    'div',
    {
      'data-testid': 'motion-config',
      'data-reduced-motion': reducedMotion,
    },
    children,
  );

// Stable references — `motion-features.test.ts` does `expect(features).toBe(domMax)`.
// Both sides of the comparison resolve to this same module, so the same object
// is returned on every import.
export const domMax = { __mock: 'motion/domMax' } as const;
export const domAnimation = { __mock: 'motion/domAnimation' } as const;

// Hooks — defensive stubs. Costless to export, prevents future test friction.
// Explicit returns: vitest 5's inferred vi.fn() types reference the non-portable
// internal `Procedure` type (TS2883 under declaration emit).
export const useAnimation = () => ({
  start: vi.fn() as ReturnType<typeof vi.fn>,
  stop: vi.fn() as ReturnType<typeof vi.fn>,
  set: vi.fn() as ReturnType<typeof vi.fn>,
});

export const useMotionValue = <T,>(initial: T) => ({
  get: () => initial,
  set: vi.fn() as ReturnType<typeof vi.fn>,
  on: vi.fn(() => () => {}) as ReturnType<typeof vi.fn>,
});

export const useTransform = vi.fn(
  <T,>(_value: unknown, _input: unknown, output: T[] | T): T =>
    Array.isArray(output) ? (output[0] as T) : (output as T),
);

export const useSpring = vi.fn(<T,>(value: T): T => value);

export const useScroll = () => ({
  scrollY: { get: () => 0, on: vi.fn(() => () => {}) },
  scrollX: { get: () => 0, on: vi.fn(() => () => {}) },
});

export const useInView = () => true;

/**
 * Reduced motion stub — returns false in tests so animations run.
 * Real code gates motion on this hook; in jsdom tests we assume
 * the user wants motion unless explicitly configured otherwise.
 */
export const useReducedMotion = () => false;
