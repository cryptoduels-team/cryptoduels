'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion } from 'framer-motion';
import { CoinVertical, DiceFive, ArrowsDownUp, Circle, Clock } from '@phosphor-icons/react';
import { cn } from '@/shared/lib/cn';
import { spring } from '@/shared/lib/motion';
import { EyebrowBadge } from '@/shared/ui/EyebrowBadge';
import { TierGrid } from '@/lobby/tier-select/TierGrid';
import { SearchButton } from '@/lobby/ui/SearchButton';
// @security Mock modules have assertMockMode() at module scope — throw in production.
import { MOCK_TIERS, MOCK_STATS } from '@/lobby/data/mock-lobby';
import type { MockTier } from '@/lobby/data/mock-lobby';

const INSTANT_GAMES = [
  { icon: CoinVertical, label: 'Cara o cruz' },
  { icon: DiceFive, label: 'Lanza dados' },
  { icon: ArrowsDownUp, label: 'Mayor/menor' },
] as const;

function resolveTierParam(param: string | null, tiers: readonly MockTier[]): number | null {
  if (param === null) return null;
  const asNum = Number(param);
  if (Number.isInteger(asNum) && tiers.some((t) => t.id === asNum)) return asNum;
  return null;
}

function LobbyContentSkeleton() {
  return (
    <div className="flex w-full flex-col items-center gap-6 px-4 py-[40px] sm:px-8 lg:px-[60px]">
      <div className="flex w-full max-w-[560px] flex-col items-center gap-7">
        <div className="h-8 w-48 animate-pulse rounded bg-surface-elevated" />
        <div className="h-12 w-64 animate-pulse rounded-xl bg-surface-elevated" />
        <div className="grid w-full grid-cols-3 gap-3">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="h-20 animate-pulse rounded-xl bg-surface-elevated" />
          ))}
        </div>
      </div>
    </div>
  );
}

function LobbyContentInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [selectedTierId, setSelectedTierId] = useState<number | null>(() =>
    resolveTierParam(searchParams.get('tier'), MOCK_TIERS),
  );

  function handleSearch() {
    if (selectedTierId === null) return;
    router.push(`/matchmaking?tier=${selectedTierId}`);
  }

  const canSearch = selectedTierId !== null;

  return (
    <div className="flex w-full flex-col items-center gap-6 px-4 py-[40px] sm:px-8 lg:px-[60px]">
      <div className="flex w-full max-w-[560px] flex-col items-center gap-8">
        {/* Header */}
        <div className="flex flex-col items-center gap-3 text-center">
          <EyebrowBadge>DUELOS INSTANTÁNEOS</EyebrowBadge>
          <h1 className="font-display text-[40px] font-bold leading-none tracking-[-0.025em] text-foreground">
            Juegos rápidos
          </h1>
          <p className="max-w-[440px] font-display text-[16px] font-normal text-text-secondary">
            Duelos 1v1 al azar. Al emparejarte, el juego se asigna automáticamente.
          </p>
        </div>

        {/* Game badges row */}
        <div
          className="flex items-center gap-3"
          role="list"
          aria-label="Juegos disponibles"
        >
          {INSTANT_GAMES.map((game, i) => {
            const GameIcon = game.icon;
            return (
              <motion.div
                key={game.label}
                role="listitem"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...spring.snappy, delay: i * 0.08 }}
                className={cn(
                  'flex items-center gap-2 rounded-full px-4 py-2',
                  'border border-border bg-background-surface',
                )}
              >
                <GameIcon size={18} weight="light" className="text-accent" aria-hidden="true" />
                <span className="font-display text-[13px] font-semibold text-text-secondary">
                  {game.label}
                </span>
              </motion.div>
            );
          })}
        </div>

        {/* Tier selection */}
        <div className="flex w-full flex-col gap-4">
          <div className="flex flex-col items-center gap-2">
            <EyebrowBadge>TARIFA DE ENTRADA</EyebrowBadge>
            <h2 className="font-display text-[28px] font-bold leading-none tracking-[-0.02em] text-foreground">
              Elige tu entrada
            </h2>
          </div>

          <TierGrid
            tiers={MOCK_TIERS}
            selectedTierId={selectedTierId}
            onSelectTier={setSelectedTierId}
          />

          {/* Online indicators */}
          <section
            className="flex items-center justify-center gap-5"
            role="status"
            aria-live="polite"
            aria-label="Estado del lobby"
          >
            <div className="flex items-center gap-1.5">
              <Circle size={7} weight="fill" className="text-accent" aria-hidden="true" />
              <span className="font-display text-[12px] font-normal text-text-secondary">
                {MOCK_STATS.playersOnline} jugadores online
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <Clock size={13} weight="light" className="text-text-dimmed" aria-hidden="true" />
              <span className="font-display text-[12px] font-normal text-text-secondary">
                Espera media: {MOCK_STATS.avgWaitTime}
              </span>
            </div>
          </section>

          {/* CTA */}
          <SearchButton disabled={!canSearch} onClick={handleSearch} />
        </div>
      </div>
    </div>
  );
}

export function LobbyContent() {
  return (
    <Suspense fallback={<LobbyContentSkeleton />}>
      <LobbyContentInner />
    </Suspense>
  );
}
