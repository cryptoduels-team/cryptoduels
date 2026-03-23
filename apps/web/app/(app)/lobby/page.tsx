import type { Metadata } from 'next';
import { LobbyContent } from '@/lobby/ui/LobbyContent';
import { StatsBar } from '@/lobby/ui/StatsBar';
import { MOCK_STATS } from '@/lobby/data/mock-lobby';

export const metadata: Metadata = {
  title: 'Lobby',
};

export default function LobbyPage() {
  return (
    <div className="flex min-h-[100dvh] flex-col">
      <div className="flex-1">
        <LobbyContent />
      </div>
      <StatsBar stats={MOCK_STATS} />
    </div>
  );
}
