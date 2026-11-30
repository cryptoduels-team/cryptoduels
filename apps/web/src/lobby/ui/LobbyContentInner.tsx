'use client';

import {
  CircleIcon,
  ClockIcon,
  CrownIcon,
  GameControllerIcon,
  LightningIcon,
} from '@phosphor-icons/react';
import { m } from 'motion/react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useOptimistic, useState, useTransition } from 'react';
import type { MockStats, MockTier } from '@/lobby/data/lobby-types';
import { MOCK_TIERS } from '@/lobby/data/lobby-types';
import { useActiveTiers } from '@/lobby/hooks/useActiveTiers';
import { TierGrid } from '@/lobby/tier-select/TierGrid';
import { GameCard } from '@/lobby/ui/GameCard';
import { SearchButton } from '@/lobby/ui/SearchButton';
import { TxStatusNotice } from '@/queue/ui/TxStatusNotice';
import { useEnterQueue } from '@/queue/useEnterQueue';
import { useQueueEntry } from '@/queue/useQueueEntry';
import { IS_MOCK_MODE } from '@/shared/lib/env';
import { useWallet } from '@/wallet/context/WalletContext';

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

function resolveTierParam(param: string | null, tiers: readonly MockTier[]): number | null {
  if (param === null) return null;
  const asNum = Number(param);
  if (Number.isInteger(asNum) && tiers.some((t) => t.id === asNum)) return asNum;
  return null;
}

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

const MODE_COPY: Record<GameMode, { title: string; description: string }> = {
  instant: {
    title: 'Juegos rápidos',
    description: 'El juego se asigna al azar al emparejarte. Duelos P2P con USDC.',
  },
  chess: {
    title: 'Ajedrez',
    description: 'Estrategia pura contra otro jugador. Duelos P2P con USDC.',
  },
  pong: {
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

  // Single source of the mode→game-type mapping (the on-chain gameType
  // constants): consumed by the escrow write AND the /matchmaking URL.
  const gameType = selectedMode === 'chess' ? 3 : selectedMode === 'pong' ? 4 : 0;
  /**
   * lobby-one-button S2/S4/S5: navigation is gated on the write outcome.
   * S5: a live entry skips the second signature — enterQueue would revert
   * AlreadyQueued. S2/S4: sign the escrow entry; navigate ONLY when
   * `enter()` reports 'confirmed'. A rejected/reverted write stays in the
   * lobby with the mapped error visible (TxStatusNotice); a 'sent' outcome
   * (tx left the wallet, receipt unverified) does not retry — a second call
   * would revert if the first confirmed — so the notice offers the explorer
   * link instead.
   */
  const {
    entry,
    error: entryError,
    isLoading: entryLoading,
    isFetching: entryFetching,
    settled: entrySettled,
  } = useQueueEntry();
  const enterQueue = useEnterQueue();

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

  async function handleSearch() {
    if (!isConnected) {
      openConnectModal();
      return;
    }
    if (selectedTierId === null) return;
    // S5-reuse / fail-forward: a read error means the entry state is unknown —
    // the player may hold a live entry the read could not see, and signing
    // again would burn a tx that reverts AlreadyQueued (JD-A-5). Fail forward:
    // /matchmaking owns the entry-gated error screen. No signing here.
    if (entryError !== null) {
      pushByMode(selectedTierId);
      return;
    }
    // S5: a live entry skips the second signature — enterQueue would revert.
    // Same stale-read gates as /matchmaking's S5 (isFetching + settled): a
    // cached EXPIRED entry revalidating in the background must not read as
    // "reuse" — signing again would revert AlreadyQueued (R3 senior gate:
    // both doors encode the same invariant).
    if (!entryLoading && !entryFetching && entrySettled && entry?.active) {
      pushByMode(selectedTierId);
      return;
    }
    // A previous write left the wallet unverified ('sent'): a second
    // enterQueue reverts if the first confirmed, so retry is not offered.
    if (enterQueue.step === 'sent') return;
    // S2/S4: sign the escrow entry; navigate ONLY when the receipt confirms
    // ('confirmed'). Anything else stays in the lobby with TxStatusNotice.
    const outcome = await enterQueue.enter(gameType, selectedTierId);
    if (outcome === 'confirmed') {
      pushByMode(selectedTierId);
    }
  }

  /** Same URL per mode the S3 spec pins (chess/pong carry the game). */
  function pushByMode(tierId: number) {
    // Derived from the gameType mapping above — one source of truth (R2).
    push(
      gameType !== 0
        ? `/matchmaking?game=${gameType}&tier=${tierId}`
        : `/matchmaking?tier=${tierId}`,
    );
  }

  const canSearch = selectedTierId !== null && !inactiveTierIds.has(selectedTierId);

  return (
    <div className="flex w-full flex-1 justify-center px-4 py-[40px] sm:px-8 lg:px-[60px]">
      <div className="flex w-full max-w-[1320px] flex-col gap-12 xl:flex-row">
        {/* Left column — game selection */}
        <div className="flex w-full min-w-0 flex-col gap-7 xl:w-[54%] xl:shrink-0">
          <div className="flex flex-col">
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
          <h2 className="font-display text-[28px] font-semibold leading-none tracking-[-0.02em] text-foreground">
            Tarifa de entrada
          </h2>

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

          {/* Primary CTA — the single door: signs the entry and navigates.
              Disabled while the entry read is in flight or the write is busy. */}
          <SearchButton
            disabled={isConnected && (!canSearch || entryLoading || enterQueue.isBusy)}
            onClick={() => void handleSearch()}
            label={isConnected ? 'Buscar oponente' : 'Conectar billetera'}
          />
          {/* The write's own notice (failed/sent + tx link) shows here: a
              rejected signature stays in the lobby with its error (S4). The
              failed/sent steps carry role=alert inside TxStatusNotice. */}
          {isConnected && enterQueue.step !== 'idle' && (
            <TxStatusNotice
              step={enterQueue.step}
              error={enterQueue.error}
              txHash={enterQueue.txHash}
            />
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
