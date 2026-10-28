import { CheckIcon } from '@phosphor-icons/react/dist/ssr';
import { cn } from '@/shared/lib/cn';

interface StepIndicatorProps {
  currentStep: 1 | 2 | 3;
}

export function StepIndicator({ currentStep }: StepIndicatorProps) {
  // Connectors light up when both adjacent steps are done.
  const connector1Active = currentStep >= 2; // done at step 2 and 3
  const connector2Active = currentStep === 3;

  return (
    <ol
      className="flex items-center justify-center gap-0 list-none m-0 p-0"
      aria-label="Pasos del depósito"
    >
      {/* Step 1 — Approve */}
      <li className="flex items-center gap-2" aria-current={currentStep === 1 ? 'step' : undefined}>
        <span
          className="flex size-8 items-center justify-center rounded-full bg-wallet-step-active"
          aria-hidden="true"
        >
          <CheckIcon size={16} weight="bold" className="text-white" />
        </span>
        <span className="font-body text-[13px] font-semibold text-wallet-step-text-active">
          Aprobar
        </span>
      </li>

      {/* Connector 1 */}
      <li aria-hidden="true">
        <div
          data-testid="step-connector-1"
          data-state={connector1Active ? 'active' : 'inactive'}
          className={cn(
            'mx-2 h-0.5 w-10 rounded-full',
            connector1Active ? 'bg-wallet-step-line-active' : 'bg-wallet-step-line-inactive',
          )}
        />
      </li>

      {/* Step 2 — Deposit */}
      <li className="flex items-center gap-2" aria-current={currentStep === 2 ? 'step' : undefined}>
        <span
          className={cn(
            'flex size-8 items-center justify-center rounded-full',
            currentStep >= 2
              ? 'bg-wallet-step-active'
              : 'border border-wallet-step-inactive-border bg-wallet-step-inactive',
          )}
          aria-hidden="true"
        >
          {currentStep >= 2 ? (
            <CheckIcon size={16} weight="bold" className="text-white" />
          ) : (
            <span className="font-mono text-[14px] font-semibold text-text-dimmed">2</span>
          )}
        </span>
        <span
          className={cn(
            'font-body text-[13px] font-semibold',
            currentStep >= 2 ? 'text-wallet-step-text-active' : 'text-wallet-step-text-inactive',
          )}
        >
          Depositar
        </span>
      </li>

      {/* Connector 2 */}
      <li aria-hidden="true">
        <div
          data-testid="step-connector-2"
          data-state={connector2Active ? 'active' : 'inactive'}
          className={cn(
            'mx-2 h-0.5 w-10 rounded-full',
            connector2Active ? 'bg-wallet-step-line-active' : 'bg-wallet-step-line-inactive',
          )}
        />
      </li>

      {/* Step 3 — Acreditado (credit confirmed) */}
      <li className="flex items-center gap-2" aria-current={currentStep === 3 ? 'step' : undefined}>
        <span
          className={cn(
            'flex size-8 items-center justify-center rounded-full',
            currentStep >= 3
              ? 'bg-wallet-step-active'
              : 'border border-wallet-step-inactive-border bg-wallet-step-inactive',
          )}
          aria-hidden="true"
        >
          {currentStep >= 3 ? (
            <CheckIcon size={16} weight="bold" className="text-white" />
          ) : (
            <span className="font-mono text-[14px] font-semibold text-text-dimmed">3</span>
          )}
        </span>
        <span
          className={cn(
            'font-body text-[13px] font-semibold',
            currentStep >= 3 ? 'text-wallet-step-text-active' : 'text-wallet-step-text-inactive',
          )}
        >
          Acreditado
        </span>
      </li>
    </ol>
  );
}
