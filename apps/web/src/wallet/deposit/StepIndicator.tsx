import { CheckIcon } from '@phosphor-icons/react/dist/ssr';
import { cn } from '@/shared/lib/cn';

interface StepIndicatorProps {
  currentStep: 1 | 2;
}

export function StepIndicator({ currentStep }: StepIndicatorProps) {
  // currentStep: 1 | 2 → step 1 is ALWAYS done by type-system guarantee
  // (no `0` state exists). The previous `step1Done = currentStep >= 1` ternary
  // chain was dead-defensive code (engram testing/withdraw-page-coverage
  // CRITICAL — inflated coverage via type-unreachable branches). If the page
  // adds a "pre-step" state in the future, widen the type to `0 | 1 | 2` and
  // restore the conditional THEN, with the corresponding test.
  const step2Active = currentStep === 2;

  return (
    <ol
      className="flex items-center justify-center gap-0 list-none m-0 p-0"
      aria-label="Pasos del depósito"
    >
      {/* Step 1 — always rendered as done given the current type contract. */}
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

      {/* Connector line — data-testid gives tests a stable hook decoupled
          from DOM-order querying (R3 cross-model MEDIUM PR feature/
          deposit-page-coverage). */}
      <li aria-hidden="true">
        <div
          data-testid="step-connector"
          data-state={step2Active ? 'active' : 'inactive'}
          className={cn(
            'mx-3 h-0.5 w-12 rounded-full',
            step2Active ? 'bg-wallet-step-line-active' : 'bg-wallet-step-line-inactive',
          )}
        />
      </li>

      {/* Step 2 */}
      <li className="flex items-center gap-2" aria-current={currentStep === 2 ? 'step' : undefined}>
        <span
          className={cn(
            'flex size-8 items-center justify-center rounded-full',
            step2Active
              ? 'bg-wallet-step-active'
              : 'border border-wallet-step-inactive-border bg-wallet-step-inactive',
          )}
          aria-hidden="true"
        >
          {step2Active ? (
            <CheckIcon size={16} weight="bold" className="text-white" />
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
      </li>
    </ol>
  );
}
