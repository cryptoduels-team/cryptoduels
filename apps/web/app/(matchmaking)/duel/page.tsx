import type { Metadata } from 'next';
import { Suspense } from 'react';
import { DuelContent } from '@/duels/ui/DuelContent';
import ErrorBoundary from '@/shared/ui/ErrorBoundary';

export const metadata: Metadata = {
  title: 'Duelo — CryptoDuels',
};

function DuelFallback() {
  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-background">
      <p className="font-display text-[22px] font-semibold text-text-secondary">
        Cargando duelo...
      </p>
    </div>
  );
}

export default function DuelPage() {
  return (
    <ErrorBoundary title="Error cargando el duelo">
      <Suspense fallback={<DuelFallback />}>
        <DuelContent />
      </Suspense>
    </ErrorBoundary>
  );
}
