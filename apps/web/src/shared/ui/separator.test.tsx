/**
 * Separator tests — Radix Separator wrapper. Covers:
 *   - data-slot="separator"
 *   - default orientation=horizontal + data-orientation attr
 *   - explicit orientation=vertical
 *   - decorative prop default true (no role) vs decorative=false (role=separator)
 *   - className passthrough
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Separator } from '@/shared/ui/separator';

describe('Separator', () => {
  it('S.1 — default: data-slot="separator", data-orientation="horizontal"', () => {
    const { container } = render(<Separator />);
    const el = container.querySelector('[data-slot="separator"]')!;
    expect(el).toBeInTheDocument();
    expect(el).toHaveAttribute('data-orientation', 'horizontal');
  });

  it('S.2 — orientation="vertical" sets data-orientation', () => {
    const { container } = render(<Separator orientation="vertical" />);
    const el = container.querySelector('[data-slot="separator"]')!;
    expect(el).toHaveAttribute('data-orientation', 'vertical');
  });

  it('S.3 — decorative=true (default): no implicit ARIA role', () => {
    render(<Separator />);
    // Radix sets role=none when decorative=true
    expect(screen.queryByRole('separator')).not.toBeInTheDocument();
  });

  it('S.4 — decorative=false: role=separator exposed to AT', () => {
    render(<Separator decorative={false} />);
    expect(screen.getByRole('separator')).toBeInTheDocument();
  });

  it('S.5 — className prop is merged', () => {
    const { container } = render(<Separator className="my-custom" />);
    expect(container.querySelector('[data-slot="separator"]')).toHaveClass('my-custom');
  });
});
