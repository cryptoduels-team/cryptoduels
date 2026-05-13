/**
 * Skeleton tests — animated pulse placeholder. Tiny primitive, 3 things to
 * assert: data-slot, default classes (animate-pulse + bg-muted), className merge.
 */

import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Skeleton } from '@/shared/ui/skeleton';

describe('Skeleton', () => {
  it('SK.1 — renders <div data-slot="skeleton">', () => {
    const { container } = render(<Skeleton />);
    const el = container.querySelector('[data-slot="skeleton"]')!;
    expect(el).toBeInTheDocument();
    expect(el.tagName).toBe('DIV');
  });

  it('SK.2 — default classes include animate-pulse + bg-muted', () => {
    const { container } = render(<Skeleton />);
    const el = container.querySelector('[data-slot="skeleton"]')!;
    expect(el).toHaveClass('animate-pulse');
    expect(el).toHaveClass('bg-muted');
  });

  it('SK.3 — className prop is merged with defaults', () => {
    const { container } = render(<Skeleton className="h-10 w-full" />);
    const el = container.querySelector('[data-slot="skeleton"]')!;
    expect(el).toHaveClass('h-10');
    expect(el).toHaveClass('w-full');
    expect(el).toHaveClass('animate-pulse');
  });
});
