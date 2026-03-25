import type { Metadata } from 'next';
import { Suspense } from 'react';
import { MatchmakingContent } from '@/matchmaking/ui/MatchmakingContent';
import ErrorBoundary from '@/shared/ui/ErrorBoundary';

export const metadata: Metadata = {
  title: 'Matchmaking — CryptoDuels',
  description: 'Buscando oponente para tu duelo.',
};

export default function MatchmakingPage() {
  return (
    <ErrorBoundary title="Error al buscar oponente">
      <Suspense fallback={null}>
        <MatchmakingContent />
      </Suspense>
    </ErrorBoundary>
  );
}
