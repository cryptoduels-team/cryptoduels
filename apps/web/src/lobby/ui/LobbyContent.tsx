'use client';

import { Circle, Clock, Crown, GameController, Lightning, Sword } from '@phosphor-icons/react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useOptimistic, useState, useTransition } from 'react';
import type { MockStats, MockTier } from '@/lobby/data/lobby-types';
import { MOCK_TIERS } from '@/lobby/data/lobby-types';
import { useActiveTiers } from '@/lobby/hooks/useActiveTiers';
import { TierGrid } from '@/lobby/tier-select/TierGrid';
import { GameCard } from '@/lobby/ui/GameCard';
import { SearchButton } from '@/lobby/ui/SearchButton';
import { IS_MOCK_MODE } from '@/shared/lib/env';
import { EyebrowBadge } from '@/shared/ui/EyebrowBadge';
import { useWallet } from '@/wallet/context/WalletContext';

function resolveTierParam(param: string | null, tiers: readonly MockTier[]): number | null {
  if (param === null) return null;
  const asNum = Number(param);
  if (Number.isInteger(asNum) && tiers.some((t) => t.id === asNum)) return asNum;
  return null;
}

function LobbyContentSkeleton() {
  return (
    <div className="flex w-full flex-1 justify-center px-4 py-[40px] sm:px-8 lg:px-[60px]">
      <div className="flex w-full max-w-[1320px] flex-col gap-12 lg:flex-row">
        {/* Left skeleton */}
        <div className="flex w-full flex-col gap-7 lg:w-[760px]">
          <div className="h-8 w-48 animate-pulse rounded bg-surface-elevated" />
          <div className="h-12 w-64 animate-pulse rounded-xl bg-surface-elevated" />
          <div className="flex flex-col gap-3.5">
            {['game-1', 'game-2', 'game-3'].map((id) => (
              <div key={id} className="h-[118px] animate-pulse rounded-2xl bg-surface-elevated" />
            ))}
          </div>
        </div>
        {/* Right skeleton */}
        <div className="flex flex-1 flex-col gap-6">
          <div className="h-8 w-40 animate-pulse rounded bg-surface-elevated" />
          <div className="grid grid-cols-2 gap-2.5">
            {['tier-1', 'tier-2', 'tier-3', 'tier-4', 'tier-5', 'tier-6'].map((id) => (
              <div key={id} className="h-[100px] animate-pulse rounded-xl bg-surface-elevated" />
            ))}
          </div>
          <div className="h-[52px] animate-pulse rounded-full bg-surface-elevated" />
        </div>
      </div>
    </div>
  );
}

type GameMode = 'instant' | 'chess' | 'pong';

const MODE_COPY: Record<GameMode, { eyebrow: string; title: string; description: string }> = {
  instant: {
    eyebrow: 'DUELOS INSTANTÁNEOS',
    title: 'Juegos rápidos',
    description: 'El juego se asigna al azar al emparejarte. Duelos P2P con USDC.',
  },
  chess: {
    eyebrow: 'DUELOS DE HABILIDAD',
    title: 'Ajedrez',
    description: 'Estrategia pura contra otro jugador. Duelos P2P con USDC.',
  },
  pong: {
    eyebrow: 'DUELOS DE HABILIDAD',
    title: 'Pong',
    description: 'Reflejos contra reflejos en tiempo real. Duelos P2P con USDC.',
  },
};

function LobbyContentInner() {
  const { push } = useRouter();
  // Do NOT destructure `get` — URLSearchParams.get is a prototype method whose
  // `this` binding is lost when extracted, throwing TypeError: Illegal
  // invocation at call time. Keep the URLSearchParams instance bound.
  // (engram bugfix/lobby-render-crash — surfaced when spec 03 unskipped.)
  const searchParams = useSearchParams();
  const { isConnected, openConnectModal } = useWallet();

  const [, startTransition] = useTransition();
  const [selectedTierId, setSelectedTierId] = useState<number | null>(() =>
    resolveTierParam(searchParams.get('tier'), MOCK_TIERS),
  );
  const [optimisticTierId, setOptimisticTierId] = useOptimistic(
    selectedTierId,
    (_current, next: number | null) => next,
  );
  const [selectedMode, setSelectedMode] = useState<GameMode>('instant');
  const [mockStats, setMockStats] = useState<MockStats | null>(null);

  const { inactiveTierIds } = useActiveTiers();

  useEffect(() => {
    if (!IS_MOCK_MODE) return;
    import('@/lobby/data/mock-lobby').then((mod) => setMockStats(mod.MOCK_STATS));
  }, []);

  function handleSelectMode(mode: GameMode) {
    startTransition(() => {
      setSelectedMode(mode);
    });
  }

  function handleSelectTier(tierId: number) {
    setOptimisticTierId(tierId);
    startTransition(() => {
      setSelectedTierId(tierId);
    });
  }

  function handleSearch() {
    if (!isConnected) {
      openConnectModal();
      return;
    }
    if (selectedTierId === null) return;
    if (selectedMode === 'chess') {
      push(`/matchmaking?game=3&tier=${selectedTierId}`);
    } else if (selectedMode === 'pong') {
      push(`/matchmaking?game=4&tier=${selectedTierId}`);
    } else {
      push(`/matchmaking?tier=${selectedTierId}`);
    }
  }

  const canSearch = selectedTierId !== null && !inactiveTierIds.has(selectedTierId);

  return (
    <div className="flex w-full flex-1 justify-center px-4 py-[40px] sm:px-8 lg:px-[60px]">
      <div className="flex w-full max-w-[1320px] flex-col gap-12 lg:flex-row">
        {/* Left column — game selection */}
        <div className="flex w-full flex-col gap-7 lg:w-[760px] lg:shrink-0">
          <div className="flex flex-col gap-3">
            <EyebrowBadge>{MODE_COPY[selectedMode].eyebrow}</EyebrowBadge>
            <h1 className="font-display text-[40px] font-semibold leading-none tracking-[-0.025em] text-foreground">
              {MODE_COPY[selectedMode].title}
            </h1>
            <p className="text-[16px] text-text-secondary">{MODE_COPY[selectedMode].description}</p>
          </div>

          <div
            className="flex flex-col gap-3.5"
            role="radiogroup"
            aria-orientation="vertical"
            aria-label="Modo de juego"
          >
            <GameCard
              icon={Lightning}
              title="Juegos rápidos"
              description="Cara o cruz, dados y mayor/menor al azar"
              duration="~8 segundos"
              isActive={selectedMode === 'instant'}
              onClick={() => handleSelectMode('instant')}
            />
            <GameCard
              icon={Crown}
              title="Ajedrez"
              description="Estrategia pura contra otro jugador"
              duration="1 minuto bala"
              isActive={selectedMode === 'chess'}
              onClick={() => handleSelectMode('chess')}
            />
            <GameCard
              icon={GameController}
              title="Pong"
              description="Reflejos contra reflejos en tiempo real"
              duration="~1 minuto"
              isActive={selectedMode === 'pong'}
              onClick={() => handleSelectMode('pong')}
            />
          </div>
        </div>

        {/* Right column — tier selection */}
        <div className="flex flex-1 flex-col gap-6">
          <div className="flex flex-col gap-3">
            <EyebrowBadge>TARIFA DE ENTRADA</EyebrowBadge>
            <h2 className="font-display text-[28px] font-semibold leading-none tracking-[-0.02em] text-foreground">
              Tarifa de entrada
            </h2>
          </div>

          <TierGrid
            tiers={MOCK_TIERS}
            selectedTierId={optimisticTierId}
            onSelectTier={handleSelectTier}
            disabledTierIds={inactiveTierIds}
          />

          {/* Online indicators */}
          {mockStats && (
            <section
              className="flex items-center justify-center gap-5"
              role="status"
              aria-live="polite"
              aria-label="Estado del lobby"
            >
              <div className="flex items-center gap-1.5">
                <Circle size={7} weight="fill" className="text-accent" aria-hidden="true" />
                <span className="font-display text-[12px] font-normal text-text-secondary">
                  {mockStats.playersOnline} jugadores online
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <Clock size={13} weight="light" className="text-text-dimmed" aria-hidden="true" />
                <span className="font-display text-[12px] font-normal text-text-secondary">
                  Espera media: {mockStats.avgWaitTime}
                </span>
              </div>
            </section>
          )}

          {/* Primary CTA */}
          <SearchButton
            disabled={!canSearch && isConnected}
            onClick={handleSearch}
            label={isConnected ? 'Buscar oponente' : 'Conectar billetera'}
          />

          {/* Secondary CTA — practice mode */}
          <Link
            href="/practica"
            className={[
              'inline-flex items-center justify-center gap-2',
              'w-full h-[52px] rounded-full',
              'border border-border bg-transparent',
              'font-display text-sm font-medium text-text-secondary',
              'hover:bg-surface-elevated hover:text-foreground',
              'active:scale-[0.98] transition-[transform,background-color,color]',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2',
            ].join(' ')}
          >
            <Sword size={16} weight="light" aria-hidden="true" />
            Practicar sin dinero
          </Link>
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
