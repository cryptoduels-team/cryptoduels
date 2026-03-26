'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Circle, Clock } from '@phosphor-icons/react';
import { EyebrowBadge } from '@/shared/ui/EyebrowBadge';
import { GameCard } from '@/lobby/ui/GameCard';
import { TierGrid } from '@/lobby/tier-select/TierGrid';
import { SearchButton } from '@/lobby/ui/SearchButton';
import { MOCK_GAMES, MOCK_TIERS, MOCK_STATS } from '@/lobby/data/mock-lobby';
import type { MockGame, MockTier } from '@/lobby/data/mock-lobby';

function resolveGameParam(param: string | null, games: readonly MockGame[]): number | null {
  if (param === null) return null;
  const asNum = Number(param);
  if (Number.isInteger(asNum) && games.some((g) => g.id === asNum)) return asNum;
  const byName = games.find(
    (g) => g.name.toLowerCase().replace(/\s+/g, '-') === param.toLowerCase(),
  );
  return byName?.id ?? null;
}

function resolveTierParam(param: string | null, tiers: readonly MockTier[]): number | null {
  if (param === null) return null;
  const asNum = Number(param);
  if (Number.isInteger(asNum) && tiers.some((t) => t.id === asNum)) return asNum;
  return null;
}

function LobbyContentSkeleton() {
  return (
    <div className="flex w-full flex-col gap-6 px-4 py-[40px] sm:px-8 lg:flex-row lg:gap-12 lg:px-[60px]">
      <div className="flex w-full shrink-0 flex-col gap-7 lg:w-[760px]">
        <div className="h-8 w-48 animate-pulse rounded bg-surface-elevated" />
        <div className="flex flex-col gap-3.5">
          <div className="h-24 animate-pulse rounded-xl bg-surface-elevated" />
          <div className="h-24 animate-pulse rounded-xl bg-surface-elevated" />
          <div className="h-24 animate-pulse rounded-xl bg-surface-elevated" />
        </div>
      </div>
    </div>
  );
}

function LobbyContentInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [selectedGameId, setSelectedGameId] = useState<number | null>(() =>
    resolveGameParam(searchParams.get('game'), MOCK_GAMES),
  );
  const [selectedTierId, setSelectedTierId] = useState<number | null>(() =>
    resolveTierParam(searchParams.get('tier'), MOCK_TIERS),
  );

  function handleSelectGame(id: number) {
    if (id !== selectedGameId) {
      setSelectedTierId(null);
    }
    setSelectedGameId(id);
  }

  function handleSearch() {
    if (selectedGameId === null || selectedTierId === null) return;
    router.push(`/matchmaking?game=${selectedGameId}&tier=${selectedTierId}`);
  }

  const canSearch = selectedGameId !== null && selectedTierId !== null;

  return (
    <div className="flex w-full flex-col gap-6 px-4 py-[40px] sm:px-8 lg:flex-row lg:gap-12 lg:px-[60px]">
      {/* Left Column — game selector */}
      <div className="flex w-full shrink-0 flex-col gap-7 lg:w-[760px]">
        {/* Header */}
        <div className="flex flex-col gap-2.5">
          <EyebrowBadge>ELIGE TU JUEGO</EyebrowBadge>
          <h1 className="font-display text-[40px] font-bold leading-none tracking-[-0.025em] text-foreground">
            ¿A qué quieres jugar?
          </h1>
          <p className="font-display text-[16px] font-normal text-text-secondary">
            Duelos 1 contra 1 en Ronin. Resultados verificados por la blockchain.
          </p>
        </div>

        {/* Game cards stack */}
        <div className="flex flex-col gap-3.5" role="group" aria-label="Selecciona un juego">
          {MOCK_GAMES.map((game) => (
            <GameCard
              key={game.id}
              game={game}
              isActive={selectedGameId === game.id}
              onClick={() => handleSelectGame(game.id)}
            />
          ))}
        </div>
      </div>

      {/* Right Column — tier selector + CTA */}
      <div className="flex flex-1 flex-col gap-6">
        {/* Header */}
        <div className="flex flex-col gap-2">
          <EyebrowBadge>TARIFA DE ENTRADA</EyebrowBadge>
          <h2 className="font-display text-[28px] font-bold leading-none tracking-[-0.02em] text-foreground">
            ¿Cuál es tu entrada?
          </h2>
        </div>

        {/* Tier grid */}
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
  );
}

export function LobbyContent() {
  return (
    <Suspense fallback={<LobbyContentSkeleton />}>
      <LobbyContentInner />
    </Suspense>
  );
}
