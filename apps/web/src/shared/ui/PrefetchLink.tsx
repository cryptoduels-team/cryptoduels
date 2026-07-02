'use client';

import Link from 'next/link';
import { preloadModule } from 'react-dom';

type PrefetchLinkProps = React.ComponentProps<typeof Link>;

/**
 * Link that prefetches route modules on hover/focus using React 19's
 * preloadModule API. Reduces navigation latency on mobile and slow networks.
 *
 * @see vercel-react-best-practices §6.10 — React DOM Resource Hints
 */
export function PrefetchLink({ href, onMouseEnter, onFocus, children, ...props }: PrefetchLinkProps) {
  function preload(e: React.MouseEvent | React.FocusEvent) {
    if (typeof window !== 'undefined' && typeof href === 'string') {
      preloadModule(href, { as: 'script' });
    }
    onMouseEnter?.(e as React.MouseEvent);
    onFocus?.(e as React.FocusEvent);
  }

  return (
    <Link href={href} onMouseEnter={preload} onFocus={preload} {...props}>
      {children}
    </Link>
  );
}
