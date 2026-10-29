'use client';

import { CheckIcon } from '@phosphor-icons/react/dist/ssr';
import { cn } from '@/shared/lib/cn';

interface StepIndicatorProps {
  currentStep: 1 | 2 | 3;
  /** Labels for each step; when omitted defaults to deposit labels. */
  labels?: [string, string, string];
  /** ARIA label for the stepper */
  ariaLabel?: string;
}

export function StepIndicator({
  currentStep,
  labels,
  ariaLabel = 'Pasos del depósito',
}: StepIndicatorProps) {
  // Default deposit labels (backward compat with existing calls)
  const stepLabels: [string, string, string] = labels ?? ['Aprobar', 'Depositar', 'Acreditado'];

  // Connectors light up when both adjacent steps are done.
  const connector1Active = currentStep >= 2;
  const connector2Active = currentStep === 3;

  return (
    <ol className="flex items-center justify-center gap-0 list-none m-0 p-0" aria-label={ariaLabel}>
      {/* Step 1 */}
      <li className="flex items-center gap-2" aria-current={currentStep === 1 ? 'step' : undefined}>
        <span
          className="flex size-8 items-center justify-center rounded-full bg-wallet-step-active"
          aria-hidden="true"
        >
          <CheckIcon size={16} weight="bold" className="text-white" />
        </span>
        <span className="font-body text-[13px] font-semibold text-wallet-step-text-active">
          {stepLabels[0]}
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

      {/* Step 2 */}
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
          {stepLabels[1]}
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

      {/* Step 3 */}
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
          {stepLabels[2]}
        </span>
      </li>
    </ol>
  );
}
