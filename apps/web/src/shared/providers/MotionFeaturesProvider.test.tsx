import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MotionFeaturesProvider } from '@/shared/providers/MotionFeaturesProvider';

// framer-motion is auto-mocked globally via `resolve.alias` in vitest.config.ts.
// The mock exposes `data-testid="lazy-motion"`, `data-strict`,
// `data-features-kind`, `data-testid="motion-config"`, and `data-reduced-motion`
// — the contract these tests assert against.

describe('MotionFeaturesProvider', () => {
  it('renders children', () => {
    const { getByText } = render(
      <MotionFeaturesProvider>
        <span>hello</span>
      </MotionFeaturesProvider>,
    );
    expect(getByText('hello')).toBeInTheDocument();
  });

  it('wraps subtree with MotionConfig reducedMotion="user" (a11y)', () => {
    const { getByTestId } = render(
      <MotionFeaturesProvider>
        <span>x</span>
      </MotionFeaturesProvider>,
    );
    expect(getByTestId('motion-config').getAttribute('data-reduced-motion')).toBe('user');
  });

  it('passes a lazy features loader (function) to LazyMotion, not a sync object', () => {
    const { getByTestId } = render(
      <MotionFeaturesProvider>
        <span>x</span>
      </MotionFeaturesProvider>,
    );
    expect(getByTestId('lazy-motion').getAttribute('data-features-kind')).toBe('function');
  });

  it('enables LazyMotion strict mode (catches <motion.X> regressions in dev)', () => {
    const { getByTestId } = render(
      <MotionFeaturesProvider>
        <span>x</span>
      </MotionFeaturesProvider>,
    );
    expect(getByTestId('lazy-motion').getAttribute('data-strict')).toBe('true');
  });

  it('nests LazyMotion inside MotionConfig (config is outermost)', () => {
    const { getByTestId } = render(
      <MotionFeaturesProvider>
        <span>x</span>
      </MotionFeaturesProvider>,
    );
    expect(getByTestId('motion-config').contains(getByTestId('lazy-motion'))).toBe(true);
  });
});
