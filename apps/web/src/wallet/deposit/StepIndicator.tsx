import { Check } from '@phosphor-icons/react/dist/ssr';
import { cn } from '@/shared/lib/cn';

interface StepIndicatorProps {
  currentStep: 1 | 2;
}

export function StepIndicator({ currentStep }: StepIndicatorProps) {
  const step1Done = currentStep >= 1;
  const step2Active = currentStep === 2;

  return (
    <div
      className="flex items-center justify-center gap-0"
      role="list"
      aria-label="Pasos del depósito"
    >
      {/* Step 1 */}
      <div
        className="flex items-center gap-2"
        role="listitem"
        aria-current={currentStep === 1 ? 'step' : undefined}
      >
        <span
          className={cn(
            'flex h-8 w-8 items-center justify-center rounded-full',
            step1Done
              ? 'bg-wallet-step-active'
              : 'border border-wallet-step-inactive-border bg-wallet-step-inactive',
          )}
          aria-hidden="true"
        >
          {step1Done ? (
            <Check size={16} weight="bold" className="text-white" />
          ) : (
            <span className="font-mono text-[14px] font-semibold text-text-dimmed">1</span>
          )}
        </span>
        <span
          className={cn(
            'font-body text-[13px] font-semibold',
            step1Done ? 'text-wallet-step-text-active' : 'text-wallet-step-text-inactive',
          )}
        >
          Aprobar
        </span>
      </div>

      {/* Connector line */}
      <div
        className={cn(
          'mx-3 h-0.5 w-12 rounded-full',
          step2Active ? 'bg-wallet-step-line-active' : 'bg-wallet-step-line-inactive',
        )}
        aria-hidden="true"
      />

      {/* Step 2 */}
      <div
        className="flex items-center gap-2"
        role="listitem"
        aria-current={currentStep === 2 ? 'step' : undefined}
      >
        <span
          className={cn(
            'flex h-8 w-8 items-center justify-center rounded-full',
            step2Active
              ? 'bg-wallet-step-active'
              : 'border border-wallet-step-inactive-border bg-wallet-step-inactive',
          )}
          aria-hidden="true"
        >
          {step2Active ? (
            <Check size={16} weight="bold" className="text-white" />
          ) : (
            <span className="font-mono text-[14px] font-semibold text-text-dimmed">2</span>
          )}
        </span>
        <span
          className={cn(
            'font-body text-[13px] font-semibold',
            step2Active ? 'text-wallet-step-text-active' : 'text-wallet-step-text-inactive',
          )}
        >
          Depositar
        </span>
      </div>
    </div>
  );
}
