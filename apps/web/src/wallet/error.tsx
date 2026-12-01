'use client';

// Fund routes (deposit/withdraw/wallet) must always render a fail-safe boundary.

import { ArrowLeftIcon, WarningIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import type { ErrorInfo, ReactNode } from 'react';
import { Component } from 'react';
import { cn } from '@/shared/lib/cn';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export class WalletErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    // Log error for debugging but do NOT expose details to the user
    console.error(
      JSON.stringify({
        action: 'wallet_error_boundary',
        error: error.message,
        componentStack: errorInfo.componentStack,
        timestamp: Date.now(),
      }),
    );
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-background px-6">
          <div className="flex flex-col items-center gap-6 text-center max-w-[400px]">
            <div
              className="flex size-16 items-center justify-center rounded-full bg-danger/10"
              aria-hidden="true"
            >
              <WarningIcon size={28} weight="light" className="text-danger" />
            </div>

            <div className="flex flex-col gap-2">
              <h1 className="font-display text-[24px] font-bold text-foreground tracking-[-0.5px]">
                Error en la billetera
              </h1>
              <p className="font-body text-[14px] text-text-secondary">
                Algo salió mal al cargar tu billetera. Por favor intenta de nuevo.
              </p>
            </div>

            <div role="alert" className="sr-only">
              Error en la billetera. Por favor intenta de nuevo.
            </div>

            <button
              type="button"
              onClick={() => window.location.reload()}
              className={cn(
                'inline-flex items-center gap-2 rounded-full px-6 py-3',
                'font-display text-[14px] font-bold text-background',
                'bg-accent hover:bg-accent-hover transition-colors',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                'focus-visible:ring-offset-2 focus-visible:ring-offset-background',
              )}
            >
              Reintentar
            </button>

            <Link
              href="/wallet"
              className={cn(
                'inline-flex items-center gap-2 rounded-full px-6 py-3',
                'font-display text-[14px] font-bold text-text-secondary',
                'hover:text-foreground transition-colors',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                'focus-visible:ring-offset-2 focus-visible:ring-offset-background',
              )}
            >
              <ArrowLeftIcon size={14} weight="light" aria-hidden="true" />
              Volver a billetera
            </Link>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
