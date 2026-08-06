/**
 * MagneticButton — Apple design contract (hevd-04)
 *
 * Magnetic Button is a responsive button that follows the cursor within
 * a bounded radius, creating a tactile, physics-driven interaction.
 * Requires motion/react (@motion/react / framer-motion).
 *
 * RED — stub exports a plain <button>. Behavior assertions FAIL
 * until magnetic motion, spring physics, and pointer tracking are
 * wired in the real implementation.
 */

import { MagneticButton } from '@/components/MagneticButton';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

describe('MagneticButton — render contract (RED stub)', () => {
  it('MB.1 — renders children', () => {
    render(<MagneticButton>Click me</MagneticButton>);
    const btn = screen.getByRole('button', { name: 'Click me' });
    expect(btn).toHaveTextContent('Click me');
  });

  it('MB.2 — renders a <button> with role=button', () => {
    render(<MagneticButton data-testid="mb">Click me</MagneticButton>);
    expect(screen.getByRole('button', { name: 'Click me' })).toHaveAttribute(
      'data-testid',
      'mb',
    );
  });

  it('MB.3 — onClick fires on click', () => {
    const onClick = vi.fn();
    render(
      <MagneticButton onClick={onClick} data-testid="mb-oc">
        Click me
      </MagneticButton>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Click me' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('MB.4 — onClick does NOT fire when disabled', () => {
    const onClick = vi.fn();
    render(
      <MagneticButton disabled onClick={onClick} data-testid="mb-dis">
        Click me
      </MagneticButton>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Click me' }));
    expect(onClick).not.toHaveBeenCalled();
  });

  // --- BEHAVIOR ASSERTIONS — these FAIL with the stub (RED state) ---

  it('MB.5 — must have motion button wrapper (motion.button from motion/react)', () => {
    render(<MagneticButton data-testid="mb-motion">Motion test</MagneticButton>);
    const btn = screen.getByText('Motion test');

    // After implementation, the button must be wrapped by
    // motion.button (from motion/react / framer-motion).
    // Check for motion-specific attribute or data-testid pattern.
    // The stub uses a plain <button> without motion.
    const motionWrapper = btn.closest('[data-motion-button="true"]');
    expect(motionWrapper).toBeInTheDocument();
  });

  it('MB.6 — must have spring physics configured via motion', () => {
    render(<MagneticButton>Motion springs</MagneticButton>);
    const btn = screen.getByText('Motion springs');

    // After implementation, button should have spring config.
    // Check for data-spring or style-based spring config.
    const springConfig = btn.getAttribute('data-spring-config');
    expect(springConfig).toBeTruthy();
  });

  it('MB.7 — pointer proximity tracking must enable magnetic pull', () => {
    render(
      <MagneticButton data-testid="mb-pull">
        Magnetic pull
      </MagneticButton>,
    );
    const btn = screen.getByText('Magnetic pull') as HTMLButtonElement;

    // The stub does not have pointer tracking.
    // After implementation, this attribute should be present on mount.
    expect(btn).toHaveAttribute('data-magnetic-activated');
  });
});