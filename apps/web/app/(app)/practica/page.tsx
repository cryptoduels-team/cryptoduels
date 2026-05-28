import type { Metadata } from 'next';
import { PracticeContent } from '@/practice/ui/PracticeContent';
import type { PracticeGameId } from '@/practice/types';

export const metadata: Metadata = {
  title: 'Modo práctica',
};

interface PracticaPageProps {
  searchParams: Promise<{ game?: string }>;
}

const VALID_GAME_IDS: readonly PracticeGameId[] = [
  'coin-flip',
  'dice',
  'higher-lower',
  'chess',
  'pong',
];

function resolveGameId(param: string | undefined): PracticeGameId | undefined {
  if (!param) return undefined;
  return VALID_GAME_IDS.includes(param as PracticeGameId)
    ? (param as PracticeGameId)
    : undefined;
}

/**
 * Practice mode page — Server Component shell.
 *
 * Reads optional ?game=<id> to skip the choosing phase.
 * The PracticeContent component is a client boundary that manages the
 * full practice session lifecycle without any wallet / on-chain dependencies.
 */
export default async function PracticaPage({ searchParams }: PracticaPageProps) {
  const { game } = await searchParams;
  const initialGameId = resolveGameId(game);

  return (
    <div className="flex min-h-[100dvh] flex-col">
      <PracticeContent initialGameId={initialGameId} />
    </div>
  );
}
