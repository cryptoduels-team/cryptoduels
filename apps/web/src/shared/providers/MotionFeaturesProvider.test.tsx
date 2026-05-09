import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MotionFeaturesProvider } from '@/shared/providers/MotionFeaturesProvider';

vi.mock('framer-motion', () => ({
  LazyMotion: ({
    children,
    features,
    strict,
  }: {
    children: React.ReactNode;
    features: unknown;
    strict?: boolean;
  }) => (
    <div
      data-testid="lazy-motion"
      data-strict={String(strict ?? false)}
      data-features-kind={typeof features}
    >
      {children}
    </div>
  ),
  MotionConfig: ({
    children,
    reducedMotion,
  }: {
    children: React.ReactNode;
    reducedMotion?: string;
  }) => (
    <div data-testid="motion-config" data-reduced-motion={reducedMotion}>
      {children}
    </div>
  ),
}));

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
