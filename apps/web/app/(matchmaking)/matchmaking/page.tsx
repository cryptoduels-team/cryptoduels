import type { Metadata } from 'next';
import { Suspense } from 'react';
import { MatchmakingContent } from '@/matchmaking/ui/MatchmakingContent';

export const metadata: Metadata = {
  title: 'Matchmaking — CryptoDuels',
  description: 'Buscando oponente para tu duelo.',
};

export default function MatchmakingPage() {
  return (
    <Suspense fallback={null}>
      <MatchmakingContent />
    </Suspense>
  );
}
