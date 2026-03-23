import type { Metadata } from 'next';
import { HistoryContent } from '@/history/ui/HistoryContent';
import { HistoryEmptyState } from '@/history/ui/HistoryEmptyState';
import { MOCK_DUELS } from '@/history/data/mock-duels';

export const metadata: Metadata = {
  title: 'Historial — CryptoDuels',
  description: 'Revisa tu historial de duelos, estadísticas y resultados verificados on-chain.',
};

export default function HistoryPage() {
  const hasDuels = MOCK_DUELS.length > 0;

  if (!hasDuels) {
    return <HistoryEmptyState />;
  }

  return <HistoryContent />;
}
