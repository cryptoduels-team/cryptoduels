import { CheckCircleIcon, LockOpenIcon, SparkleIcon } from '@phosphor-icons/react';
import { cn } from '@/shared/lib/cn';

interface TrustStripProps {
  className?: string;
}

/**
 * Bottom fact strip — shared by deposit and withdraw pages.
 *
 * Matches Frame 08/09 geometry: padding [16, 0, 0, 0], top border,
 * four fact items with gap 7, space_between.
 */
export function TrustStrip({ className }: TrustStripProps) {
  return (
    <div className={cn('border-t border-line px-6 py-4', className)}>
      <ul className="mx-auto flex max-w-[1280px] list-none gap-6 text-[12px] font-body text-text-muted">
        <li className="flex items-center gap-2">
          <CheckCircleIcon
            size={14}
            weight="fill"
            className="shrink-0 text-text-muted"
            aria-hidden="true"
          />
          <span>Disponible 24/7, incluso con el backend caído</span>
        </li>
        <li className="flex items-center gap-2">
          <LockOpenIcon
            size={14}
            weight="fill"
            className="shrink-0 text-text-muted"
            aria-hidden="true"
          />
          <span>Sin custodia: el contrato guarda tu USDC</span>
        </li>
        <li className="flex items-center gap-2">
          <SparkleIcon
            size={14}
            weight="fill"
            className="shrink-0 text-text-muted"
            aria-hidden="true"
          />
          <span>Gas de red en Ronin</span>
        </li>
        <li className="flex items-center gap-2">
          <LockOpenIcon
            size={14}
            weight="fill"
            className="shrink-0 text-text-muted"
            aria-hidden="true"
          />
          <span className="text-[11px]">
            Puedes retirar aunque el backend esté caído: la función withdraw del contrato no depende
            de nosotros.
          </span>
        </li>
      </ul>
    </div>
  );
}
