'use client';

import { m, useMotionValue, useSpring, useTransform } from 'motion/react';
import { type ReactNode, useEffect, useRef } from 'react';

interface MagneticButtonProps {
  children: ReactNode;
  /** Strength of the magnetic pull (0-1). Default 0.3 */
  strength?: number;
  className?: string;
  disabled?: boolean;
  onClick?: React.ButtonHTMLAttributes<HTMLButtonElement>['onClick'];
  'data-testid'?: string;
}

/** Magnetic button that follows the cursor with spring physics.
 * Uses motion/react's useMotionValue (NOT React state) to avoid
 * render-cycle re-entry for continuous animations.
 * No-op on touch devices (checks matchMedia '(hover: hover)').
 *
 * Apple pattern: cursor-reactive micro-interaction adds haptic depth
 * to CTAs and interactive elements. The spring release (damping 15)
 * gives the button a satisfying snap-back. */
export function MagneticButton({
  children,
  strength = 0.3,
  className,
  disabled,
  onClick,
  'data-testid': testId,
}: MagneticButtonProps) {
  const ref = useRef<HTMLButtonElement>(null);

  // Motion values — live position, outside React render cycle
  const x = useMotionValue(0);
  const y = useMotionValue(0);

  // Spring physics for smooth follow
  const springX = useSpring(x, { stiffness: 150, damping: 15, mass: 0.1 });
  const springY = useSpring(y, { stiffness: 150, damping: 15, mass: 0.1 });

  // Subtle scale based on displacement for "stretch" effect
  const scale = useTransform([springX, springY], (latest: number[]) => {
    const [vx, vy] = latest as [number, number];
    return 1 + Math.sqrt(vx * vx + vy * vy) * 0.001 * strength;
  });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    // Skip on touch devices — magnetic pull requires hover
    const mql = window.matchMedia('(hover: hover)');
    if (!mql.matches) return;

    const onPointerMove = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      x.set((e.clientX - centerX) * strength);
      y.set((e.clientY - centerY) * strength);
    };

    const onPointerLeave = () => {
      x.set(0);
      y.set(0);
    };

    el.addEventListener('pointermove', onPointerMove);
    el.addEventListener('pointerleave', onPointerLeave);

    return () => {
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('pointerleave', onPointerLeave);
    };
  }, [strength, x, y]);

  return (
    <m.button
      ref={ref}
      type="button"
      style={{ x: springX, y: springY, scale }}
      className={className}
      data-magnetic
      disabled={disabled}
      onClick={onClick}
      data-testid={testId}
    >
      {children}
    </m.button>
  );
}
