'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowLeft, ShieldCheck, Lock } from '@phosphor-icons/react/dist/ssr';
import { StepIndicator } from '@/wallet/deposit/StepIndicator';
import { AmountInput } from '@/wallet/ui/AmountInput';
import { QuickAmountPills } from '@/wallet/ui/QuickAmountPills';
import { DEPOSIT_QUICK_AMOUNTS } from '@/wallet/data/mock-transactions';
import { cn } from '@/shared/lib/cn';
import { isPositiveUSDC, formatUSDCDisplay } from '@/shared/lib/usdc';

export function DepositPage() {
  const [amount, setAmount] = useState('50.00');
  const [step] = useState<1 | 2>(1);

  const hasAmount = amount !== '' && isPositiveUSDC(amount);

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background">
      {/* Page header */}
      <div className="mx-auto flex w-full max-w-[1440px] flex-col items-center gap-1.5 px-6 pb-2 pt-[108px]">
        <h1 className="font-display text-[36px] font-bold tracking-[-0.8px] text-foreground text-center">
          Depositar USDC
        </h1>
        <p className="font-body text-[15px] text-text-secondary text-center">
          Dos pasos: aprueba y luego deposita
        </p>
      </div>

      {/* Step indicator */}
      <div className="flex justify-center px-6 py-4">
        <StepIndicator currentStep={step} />
      </div>

      {/* Card */}
      <div className="mx-auto w-full max-w-[600px] px-4 pb-16 pt-4">
        {/* Back link */}
        <Link
          href="/wallet"
          className={cn(
            'mb-4 flex items-center gap-1.5',
            'font-body text-[13px] font-medium text-text-muted',
            'transition-colors hover:text-text-secondary',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
          )}
          aria-label="Volver a wallet"
        >
          <ArrowLeft size={14} weight="light" aria-hidden="true" />
          Volver
        </Link>

        <div className="rounded-[24px] border border-border-subtle bg-background-subtle p-1.5">
          <div className="flex flex-col gap-5 rounded-[20px] bg-background-surface px-7 py-7">
            <AmountInput
              value={amount}
              onChange={setAmount}
              label="Cantidad"
              sublabel="Balance wallet: 1,250.00 USDC"
            />

            <QuickAmountPills
              amounts={DEPOSIT_QUICK_AMOUNTS}
              selected={amount}
              onSelect={setAmount}
            />

            {/* Fee info */}
            <div className="flex items-center gap-2">
              <ShieldCheck
                size={14}
                weight="light"
                className="shrink-0 text-accent"
                aria-hidden="true"
              />
              <span className="font-body text-[13px] font-medium text-accent">
                Sin comisión de depósito
              </span>
            </div>

            {/* Trust note */}
            <div className="flex items-start gap-1.5">
              <Lock
                size={12}
                weight="light"
                className="mt-0.5 shrink-0 text-text-dimmed"
                aria-hidden="true"
              />
              <span className="font-body text-[11px] text-text-dimmed">
                Aprobación exacta — nunca pedimos acceso ilimitado a tu USDC
              </span>
            </div>

            {/* CTA */}
            <button
              type="button"
              disabled={!hasAmount}
              className={cn(
                'flex w-full items-center justify-center rounded-full py-4',
                'font-display text-[16px] font-bold text-accent-foreground',
                'transition-colors focus-visible:outline-none',
                'focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2',
                'focus-visible:ring-offset-background-surface',
                hasAmount ? 'bg-accent hover:bg-accent-hover' : 'cursor-not-allowed bg-accent/40',
              )}
              aria-disabled={!hasAmount}
            >
              {hasAmount ? `Aprobar ${formatUSDCDisplay(amount)} USDC` : 'Aprobar USDC'}
            </button>

            <div className="h-px bg-border-subtle" aria-hidden="true" />

            {/* Notes */}
            <div className="flex flex-col gap-2">
              <p className="font-body text-[11px] text-text-dimmed">
                Paso 1 de 2: Aprueba tu wallet para transferir USDC
              </p>
              <div className="flex items-center gap-1.5">
                <ShieldCheck
                  size={12}
                  weight="light"
                  className="shrink-0 text-text-dimmed"
                  aria-hidden="true"
                />
                <span className="font-body text-[11px] text-text-dimmed">
                  Solo aprobación exacta — revocada tras el depósito
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
