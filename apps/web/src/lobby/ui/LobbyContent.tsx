'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Circle, Clock } from '@phosphor-icons/react';
import { EyebrowBadge } from '@/shared/ui/EyebrowBadge';
import { GameCard } from '@/lobby/ui/GameCard';
import { TierGrid } from '@/lobby/tier-select/TierGrid';
import { SearchButton } from '@/lobby/ui/SearchButton';
import { MOCK_GAMES, MOCK_TIERS, MOCK_STATS } from '@/lobby/data/mock-lobby';

export function LobbyContent() {
  const router = useRouter();
  const [selectedGameId, setSelectedGameId] = useState<number | null>(null);
  const [selectedTierId, setSelectedTierId] = useState<number | null>(null);

  function handleSelectGame(id: number) {
    setSelectedGameId((prev) => {
      // Reset tier selection when game changes
      if (id !== prev) {
        setSelectedTierId(null);
      }
      return id;
    });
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
          <EyebrowBadge>SELECT GAME</EyebrowBadge>
          <h1 className="font-display text-[40px] font-bold leading-none tracking-[-0.025em] text-foreground">
            Elige tu juego
          </h1>
          <p className="font-display text-[16px] font-normal text-text-secondary">
            Duelos P2P en Ronin. Resultados verificados por VRF.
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
          <EyebrowBadge>ENTRY FEE</EyebrowBadge>
          <h2 className="font-display text-[28px] font-bold leading-none tracking-[-0.02em] text-foreground">
            Tarifa de entrada
          </h2>
        </div>

        {/* Tier grid */}
        <TierGrid
          tiers={MOCK_TIERS}
          selectedTierId={selectedTierId}
          onSelectTier={setSelectedTierId}
        />

        {/* Online indicators */}
        <div
          className="flex items-center justify-center gap-5"
          aria-label="Estado del lobby"
        >
          <div className="flex items-center gap-1.5">
            <Circle
              size={7}
              weight="fill"
              className="text-accent"
              aria-hidden="true"
            />
            <span className="font-display text-[12px] font-normal text-text-secondary">
              {MOCK_STATS.playersOnline} jugadores online
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Clock
              size={13}
              weight="light"
              className="text-text-dimmed"
              aria-hidden="true"
            />
            <span className="font-display text-[12px] font-normal text-text-secondary">
              Espera media: {MOCK_STATS.avgWaitTime}
            </span>
          </div>
        </div>

        {/* CTA */}
        <SearchButton disabled={!canSearch} onClick={handleSearch} />
      </div>
    </div>
  );
}
