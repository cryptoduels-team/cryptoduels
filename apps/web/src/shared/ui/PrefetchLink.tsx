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
export function PrefetchLink({
  href,
  onMouseEnter,
  onFocus,
  children,
  ...props
}: PrefetchLinkProps) {
  function handleMouseEnter(e: React.MouseEvent<HTMLAnchorElement>) {
    if (typeof window !== 'undefined' && typeof href === 'string') {
      preloadModule(href, { as: 'script' });
    }
    onMouseEnter?.(e);
  }

  function handleFocus(e: React.FocusEvent<HTMLAnchorElement>) {
    if (typeof window !== 'undefined' && typeof href === 'string') {
      preloadModule(href, { as: 'script' });
    }
    onFocus?.(e);
  }

  return (
    <Link href={href} onMouseEnter={handleMouseEnter} onFocus={handleFocus} {...props}>
      {children}
    </Link>
  );
}
