'use client';

import { VAULT_READ_FRAGMENTS } from '@cryptoduels/shared/constants/vault-abi';
import {
  CircleIcon,
  ClockIcon,
  CrownIcon,
  GameControllerIcon,
  LightningIcon,
  SwordIcon,
} from '@phosphor-icons/react';
import { m } from 'motion/react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useOptimistic, useState, useTransition } from 'react';
import { useReadContract } from 'wagmi';
import { CHAIN_ID, VAULT_ADDRESS } from '@/contracts/addresses';
import type { MockStats, MockTier } from '@/lobby/data/lobby-types';
import { MOCK_TIERS } from '@/lobby/data/lobby-types';
import { useActiveTiers } from '@/lobby/hooks/useActiveTiers';
import { TierGrid } from '@/lobby/tier-select/TierGrid';
import { GameCard } from '@/lobby/ui/GameCard';
import { SearchButton } from '@/lobby/ui/SearchButton';
import { QueueSection } from '@/queue/ui/QueueSection';
import { useQueueEntry } from '@/queue/useQueueEntry';
import { IS_MOCK_MODE } from '@/shared/lib/env';
import { EyebrowBadge } from '@/shared/ui/EyebrowBadge';
import { useWallet } from '@/wallet/context/WalletContext';
import { useWsContext } from '@/ws/WebSocketProvider';

// ─── Stagger variants for game card list (D3: staggered orchestration) ───
// Parent and children MUST reside in the identical Client Component tree.
// Stagger delay: 80ms between items. Each child uses spring physics.
const gameListVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.08,
    },
  },
};

const gameCardVariants = {
  hidden: { opacity: 0, y: 12 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { type: 'spring' as const, stiffness: 200, damping: 20 },
  },
};

// ─── scheduler.yield helper (D5: INP budget) ───
// Wraps long tasks so the browser can paint before heavy work.
// scheduler.yield() is available in Chromium 111+ (limited availability —
// not Baseline). Falls back to requestIdleCallback with timeout, or direct
// execution in any other browser, so selection works everywhere.
function yieldSchedule<T extends (...args: Parameters<T>) => void>(
  fn: T,
  ...args: Parameters<T>
): void {
  if (typeof scheduler !== 'undefined' && typeof scheduler.yield === 'function') {
    // scheduler.yield() takes no callback — it returns a Promise and resumes
    // on a later task at "user-visible" priority. Chain the continuation via
    // .then() so the state update still runs. (Passing a callback was ignored
    // by browsers and silently dropped the update in production.) The .catch()
    // keeps the update fail-open if the scheduler ever abandons the yield
    // (e.g. an aborted surrounding task) — a dropped selection must never
    // recur silently.
    void scheduler
      .yield()
      .then(() => fn(...args))
      .catch(() => fn(...args));
  } else if ('requestIdleCallback' in window) {
    // Fallback: requestIdleCallback with 100ms timeout
    // ensures the work still runs even if no idle period is available
    window.requestIdleCallback(() => fn(...args), { timeout: 100 });
  } else {
    // Last resort: direct execution (blocks main thread)
    fn(...args);
  }
}

// ─── Pure helper: resolveTierParam ───
function resolveTierParam(param: string | null, tiers: readonly MockTier[]): number | null {
  if (param === null) return null;
  const asNum = Number(param);
  if (Number.isInteger(asNum) && tiers.some((t) => t.id === asNum)) return asNum;
  return null;
}

// ─── LobbyContentSkeleton ───
function LobbyContentSkeleton() {
  return (
    <div className="flex w-full flex-1 justify-center px-4 py-[40px] sm:px-8 lg:px-[60px]">
      <div className="flex w-full max-w-[1320px] flex-col gap-12 xl:flex-row">
        {/* Left skeleton */}
        <div className="flex w-full min-w-0 flex-col gap-7 xl:w-[54%] xl:shrink-0">
          <div className="h-8 w-48 animate-pulse rounded bg-surface-elevated" />
          <div className="h-12 w-64 animate-pulse rounded-xl bg-surface-elevated" />
          <div className="flex flex-col gap-3.5">
            {['game-1', 'game-2', 'game-3'].map((id) => (
              <div key={id} className="h-[118px] animate-pulse rounded-2xl bg-surface-elevated" />
            ))}
          </div>
        </div>
        {/* Right skeleton */}
        <div className="flex min-w-0 flex-1 flex-col gap-6">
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

  // VRF fee — read once, shared by the QueueSection.
  const {
    data: vrfFee,
    isError: feeReadFailed,
    refetch: refetchFee,
  } = useReadContract({
    address: VAULT_ADDRESS,
    abi: VAULT_READ_FRAGMENTS,
    functionName: 'vrfFeeFallback',
    chainId: CHAIN_ID,
    query: {
      enabled: Boolean(VAULT_ADDRESS),
      staleTime: 60_000,
      refetchOnWindowFocus: 'always',
      retry: 2,
    },
  });

  const gameType = selectedMode === 'chess' ? 3 : selectedMode === 'pong' ? 4 : 0;

  const wsCtx = useWsContext(); // commitRequired: null when not paired
  const commitRequired = wsCtx?.commitRequired ?? null;
  const { entry, error: entryError, isLoading: entryLoading } = useQueueEntry(); // ADR-0036 T5: single door to /matchmaking
  // Hint only on a resolved read with no live entry — an in-flight or failed
  // read gets none; /matchmaking shows its own error screen there.
  const noLiveEntry = !entryLoading && !entryError && !entry?.active;
  const [showEntryHint, setShowEntryHint] = useState(false);

  useEffect(() => {
    if (!IS_MOCK_MODE) return;
    import('@/lobby/data/mock-lobby').then((mod) => setMockStats(mod.MOCK_STATS));
  }, []);

  // D5: scheduler.yield — game mode selection yields to keep INP < 200ms
  function handleSelectMode(mode: GameMode) {
    yieldSchedule((m: GameMode) => {
      startTransition(() => {
        setSelectedMode(m);
      });
    }, mode);
  }

  // D5: scheduler.yield — tier selection yields to keep INP < 200ms
  function handleSelectTier(tierId: number) {
    yieldSchedule((id: number) => {
      setOptimisticTierId(id);
      startTransition(() => {
        setSelectedTierId(id);
      });
    }, tierId);
  }

  function handleSearch() {
    if (!isConnected) {
      openConnectModal();
      return;
    }
    if (selectedTierId === null) return;
    if (noLiveEntry) {
      setShowEntryHint(true);
      return;
    }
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
      <div className="flex w-full max-w-[1320px] flex-col gap-12 xl:flex-row">
        {/* Left column — game selection */}
        <div className="flex w-full min-w-0 flex-col gap-7 xl:w-[54%] xl:shrink-0">
          <div className="flex flex-col gap-3">
            <EyebrowBadge>{MODE_COPY[selectedMode].eyebrow}</EyebrowBadge>
            <h1 className="font-display text-[40px] font-semibold leading-none tracking-[-0.025em] text-foreground">
              {MODE_COPY[selectedMode].title}
            </h1>
            <p className="text-[16px] text-text-secondary">{MODE_COPY[selectedMode].description}</p>
          </div>

          {/* D3: Staggered orchestration — container with staggerChildren */}
          <m.div
            className="flex flex-col gap-3.5"
            role="radiogroup"
            aria-orientation="vertical"
            aria-label="Modo de juego"
            variants={gameListVariants}
            initial="hidden"
            animate="visible"
          >
            <GameCard
              icon={LightningIcon}
              title="Juegos rápidos"
              description="Cara o cruz, dados y mayor/menor al azar"
              duration="~8 segundos"
              isActive={selectedMode === 'instant'}
              onClick={() => handleSelectMode('instant')}
              variants={gameCardVariants}
            />
            <GameCard
              icon={CrownIcon}
              title="Ajedrez"
              description="Estrategia pura contra otro jugador"
              duration="1 minuto bala"
              isActive={selectedMode === 'chess'}
              onClick={() => handleSelectMode('chess')}
              variants={gameCardVariants}
            />
            <GameCard
              icon={GameControllerIcon}
              title="Pong"
              description="Reflejos contra reflejos en tiempo real"
              duration="~1 minuto"
              isActive={selectedMode === 'pong'}
              onClick={() => handleSelectMode('pong')}
              variants={gameCardVariants}
            />
          </m.div>
        </div>

        {/* Right column — tier selection */}
        <div className="flex min-w-0 flex-1 flex-col gap-6">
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

          {mockStats && (
            <section
              className="flex items-center justify-center gap-5"
              role="status"
              aria-live="polite"
              aria-label="Estado del lobby"
            >
              <div className="flex items-center gap-1.5">
                <CircleIcon size={7} weight="fill" className="text-accent" aria-hidden="true" />
                <span className="font-display text-[12px] font-normal text-text-secondary">
                  {mockStats.playersOnline} jugadores online
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <ClockIcon
                  size={13}
                  weight="light"
                  className="text-text-dimmed"
                  aria-hidden="true"
                />
                <span className="font-display text-[12px] font-normal text-text-secondary">
                  Espera media: {mockStats.avgWaitTime}
                </span>
              </div>
            </section>
          )}

          {/* Primary CTA — disabled while the entry read is in flight. */}
          <SearchButton
            disabled={isConnected && (!canSearch || entryLoading)}
            onClick={handleSearch}
            label={isConnected ? 'Buscar oponente' : 'Conectar billetera'}
          />
          {showEntryHint && noLiveEntry && (
            <p role="alert">Entra en la cola primero para buscar oponente.</p>
          )}

          {/* Queue entry — enter, wait, create */}
          {selectedTierId !== null && (
            <QueueSection
              gameType={gameType}
              tierId={selectedTierId}
              vrfFee={vrfFee}
              commitRequired={commitRequired}
              onBack={undefined}
            />
          )}

          {feeReadFailed && (
            <article
              role="alert"
              className="w-full rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4"
            >
              <p className="text-[13px] text-amber-400">
                No se pudo leer la comisión de azar. Sin ese dato no se puede crear un duelo de
                azar.
              </p>
              <button
                type="button"
                onClick={() => void refetchFee()}
                className="mt-2 text-[13px] text-accent underline-offset-2 hover:underline"
              >
                Reintentar
              </button>
            </article>
          )}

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
            <SwordIcon size={16} weight="light" aria-hidden="true" />
            Practicar sin dinero
          </Link>
        </div>
      </div>
    </div>
  );
}

export function LobbyContentBody() {
  return (
    <Suspense fallback={<LobbyContentSkeleton />}>
      <LobbyContentInner />
    </Suspense>
  );
}
