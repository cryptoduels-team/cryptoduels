/**
 * DoubleBezelCard tests — decorative double-border card with 3 variants.
 * Covers all 6 branch combinations (3 variants × outer/inner classes) and
 * className/outerClassName passthrough.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DoubleBezelCard } from '@/shared/ui/DoubleBezelCard';

describe('DoubleBezelCard — render contract', () => {
  it('DBC.1 — renders 2 nested divs: data-slot="card-outer" wrapping data-slot="card-inner"', () => {
    const { container } = render(<DoubleBezelCard>body</DoubleBezelCard>);
    const outer = container.querySelector('[data-slot="card-outer"]')!;
    const inner = container.querySelector('[data-slot="card-inner"]')!;
    expect(outer).toBeInTheDocument();
    expect(inner).toBeInTheDocument();
    expect(outer).toContainElement(inner as HTMLElement);
  });

  it('DBC.2 — children rendered inside the inner card', () => {
    render(<DoubleBezelCard>my-body-content</DoubleBezelCard>);
    expect(screen.getByText('my-body-content')).toBeInTheDocument();
  });
});

describe('DoubleBezelCard — variant branches', () => {
  it('DBC.3 — variant="default": outer has border-border-subtle, inner is bg-background-surface', () => {
    const { container } = render(<DoubleBezelCard variant="default">x</DoubleBezelCard>);
    const outer = container.querySelector('[data-slot="card-outer"]')!;
    const inner = container.querySelector('[data-slot="card-inner"]')!;
    expect(outer).toHaveClass('border-border-subtle');
    expect(inner).toHaveClass('bg-background-surface');
  });

  it('DBC.4 — variant="active": outer has border-accent + shadow-glow, inner has bg-accent-bg-faint', () => {
    const { container } = render(<DoubleBezelCard variant="active">x</DoubleBezelCard>);
    const outer = container.querySelector('[data-slot="card-outer"]')!;
    const inner = container.querySelector('[data-slot="card-inner"]')!;
    expect(outer).toHaveClass('border-accent');
    expect(outer).toHaveClass('shadow-[var(--shadow-glow-accent)]');
    expect(inner).toHaveClass('bg-accent-bg-faint');
    // Active variant should NOT have the default border.
    expect(outer).not.toHaveClass('border-border-subtle');
  });

  it('DBC.5 — variant="muted": outer has border-border (not subtle/accent), inner is bg-background-surface', () => {
    const { container } = render(<DoubleBezelCard variant="muted">x</DoubleBezelCard>);
    const outer = container.querySelector('[data-slot="card-outer"]')!;
    const inner = container.querySelector('[data-slot="card-inner"]')!;
    // border-border is set; border-border-subtle and border-accent are NOT.
    expect(outer).toHaveClass('border-border');
    expect(outer).not.toHaveClass('border-border-subtle');
    expect(outer).not.toHaveClass('border-accent');
    expect(inner).toHaveClass('bg-background-surface');
  });

  it('DBC.6 — default prop (no variant passed): equivalent to variant="default"', () => {
    const { container } = render(<DoubleBezelCard>x</DoubleBezelCard>);
    expect(container.querySelector('[data-slot="card-outer"]')).toHaveClass('border-border-subtle');
  });
});

describe('DoubleBezelCard — className passthrough', () => {
  it('DBC.7 — className prop is applied to the inner card', () => {
    const { container } = render(
      <DoubleBezelCard className="my-inner-extra">x</DoubleBezelCard>,
    );
    expect(container.querySelector('[data-slot="card-inner"]')).toHaveClass('my-inner-extra');
  });

  it('DBC.8 — outerClassName prop is applied to the outer card', () => {
    const { container } = render(
      <DoubleBezelCard outerClassName="my-outer-extra">x</DoubleBezelCard>,
    );
    expect(container.querySelector('[data-slot="card-outer"]')).toHaveClass('my-outer-extra');
  });

  it('DBC.9 — both className and outerClassName: each lands on the correct element', () => {
    const { container } = render(
      <DoubleBezelCard className="inner-x" outerClassName="outer-x">
        x
      </DoubleBezelCard>,
    );
    expect(container.querySelector('[data-slot="card-inner"]')).toHaveClass('inner-x');
    expect(container.querySelector('[data-slot="card-outer"]')).toHaveClass('outer-x');
    // Cross-check: outer shouldn't have inner class and vice versa.
    expect(container.querySelector('[data-slot="card-inner"]')).not.toHaveClass('outer-x');
    expect(container.querySelector('[data-slot="card-outer"]')).not.toHaveClass('inner-x');
  });
});
