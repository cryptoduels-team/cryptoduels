/**
 * Badge tests — shadcn pill primitive. Covers:
 *   - data-slot + data-variant attrs
 *   - all 6 variants (default/secondary/destructive/outline/ghost/link)
 *   - asChild Slot.Root branch (renders <a> instead of <span>)
 *   - className merge passthrough
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Badge } from '@/shared/ui/badge';

describe('Badge — render contract', () => {
  it('B.1 — default variant: renders <span data-slot="badge" data-variant="default">', () => {
    render(<Badge>x</Badge>);
    const el = screen.getByText('x');
    expect(el.tagName).toBe('SPAN');
    expect(el).toHaveAttribute('data-slot', 'badge');
    expect(el).toHaveAttribute('data-variant', 'default');
  });

  it.each([
    ['secondary'],
    ['destructive'],
    ['outline'],
    ['ghost'],
    ['link'],
  ])('B.2 — variant=%s sets data-variant', (variant) => {
    render(<Badge variant={variant as 'secondary'}>x</Badge>);
    expect(screen.getByText('x')).toHaveAttribute('data-variant', variant);
  });

  it('B.3 — className prop is merged onto the rendered element', () => {
    render(<Badge className="my-custom-class">x</Badge>);
    expect(screen.getByText('x')).toHaveClass('my-custom-class');
  });
});

describe('Badge — asChild Slot branch', () => {
  it('B.4 — asChild=true with <a> child: renders the <a> with badge data-slot', () => {
    render(
      <Badge asChild>
        <a href="/somewhere">link-badge</a>
      </Badge>,
    );
    const link = screen.getByRole('link', { name: 'link-badge' });
    expect(link).toHaveAttribute('data-slot', 'badge');
    expect(link).toHaveAttribute('href', '/somewhere');
  });
});
