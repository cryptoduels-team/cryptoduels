import { ArrowLeftIcon } from '@phosphor-icons/react/dist/ssr';
import Link from 'next/link';
import { cn } from '@/shared/lib/cn';

/**
 * Back link that opens both money-flow form panels (frames 08/09) - one
 * anatomy, two flows, so the DRY gate sees it once.
 */
export function FlowBackLink() {
  return (
    <Link
      href="/wallet"
      className={cn(
        'flex items-center gap-1.5',
        'font-body text-[13px] font-medium text-text-muted',
        'transition-colors hover:text-text-secondary',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
      )}
      aria-label="Volver a billetera"
    >
      <ArrowLeftIcon size={14} weight="light" aria-hidden="true" />
      Volver
    </Link>
  );
}
