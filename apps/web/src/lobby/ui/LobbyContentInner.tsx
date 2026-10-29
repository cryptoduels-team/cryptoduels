'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useOptimistic, useState, useTransition } from 'react';
import { DuelIntentSection } from '@/duel-intent/ui/DuelIntentSection';
import type { MockTier } from '@/lobby/data/lobby-types';
import { MOCK_TIERS } from '@/lobby/data/lobby-types';
import { useActiveTiers } from '@/lobby/hooks/useActiveTiers';
import { TierRail } from '@/lobby/tier-select/TierRail';
import { InstantPanel } from '@/lobby/ui/InstantPanel';
import type { LiveDuelRow } from '@/lobby/ui/LiveDuelPanel';
import { LiveDuelPanel } from '@/lobby/ui/LiveDuelPanel';
import { LobbyHead } from '@/lobby/ui/LobbyHead';
import { SkillSelector } from '@/lobby/ui/SkillSelector';
import { IS_MOCK_MODE } from '@/shared/lib/env';
import { useWallet } from '@/wallet/context/WalletContext';

// ─── Scheduler.yield helper (D5: INP budget) ───
function yieldSchedule<T extends (...args: Parameters<T>) => void>(
  fn: T,
  ...args: Parameters<T>
): void {
  if (typeof scheduler !== 'undefined' && typeof scheduler.yield === 'function') {
    void scheduler
      .yield()
      .then(() => fn(...args))
      .catch(() => fn(...args));
  } else if ('requestIdleCallback' in window) {
    window.requestIdleCallback(() => fn(...args), { timeout: 100 });
  } else {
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
      <div className="flex w-full flex-col gap-5.5 lg:flex-row">
        {/* Head skeleton */}
        <div className="flex w-[760px] max-w-full flex-1 flex-col gap-2.5">
          <div className="h-[10px] w-[140px] animate-pulse rounded-sm bg-surface-elevated" />
          <div className="h-7 w-[280px] animate-pulse rounded bg-surface-elevated" />
          <div className="h-[15px] w-[420px] animate-pulse rounded-sm bg-surface-elevated" />
        </div>
      </div>
    </div>
  );
}

// ─── Inner lobby body (mounted inside Suspense) ───
function LobbyContentInner() {
  const { push } = useRouter();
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
  const [mockStats, setMockStats] = useState<{
    wins: number;
    streak: number;
    volume: string;
    avgWaitTime: string;
    duels: LiveDuelRow[];
  } | null>(null);

  const { inactiveTierIds } = useActiveTiers();

  useEffect(() => {
    if (!IS_MOCK_MODE) return;
    import('@/lobby/data/mock-lobby')
      .then((mod) => {
        setMockStats({
          wins: mod.MOCK_STATS.wins,
          streak: 3,
          volume: mod.MOCK_STATS.earnings,
          avgWaitTime: mod.MOCK_STATS.avgWaitTime,
          duels: [],
        });
      })
      .catch(() => {
        // Mock-only stats: the lobby renders without them. Silence is
        // deliberate — noConsole bans console in web and a missing stat row
        // is the visible signal in mock mode.
      });
  }, []);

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
    push(`/matchmaking?tier=${selectedTierId}`);
  }

  function handleSkillNavigate(gameId: number, tierId: number | null) {
    if (!isConnected) {
      openConnectModal();
      return;
    }
    if (tierId === null) return;
    push(`/matchmaking?game=${gameId}&tier=${tierId}`);
  }

  const canSearch = selectedTierId !== null && !inactiveTierIds.has(selectedTierId);
  const selectedTier = MOCK_TIERS.find((t) => t.id === selectedTierId);

  return (
    <div className="flex w-full flex-1 flex-col">
      {/* ──────────────────────────────────────────────────────────
          BODY — vertical, gap 22, padding [36,64], width fill
          ────────────────────────────────────────────────────────── */}
      <main className="flex w-full flex-col gap-5.5 px-4 py-9 sm:px-8 lg:px-16">
        {/* HEAD */}
        <LobbyHead wins={mockStats?.wins} streak={mockStats?.streak} volume={mockStats?.volume} />

        {/* TIER RAIL */}
        <TierRail
          tiers={MOCK_TIERS}
          selectedTierId={optimisticTierId}
          onSelectTier={handleSelectTier}
          disabledTierIds={inactiveTierIds}
        />

        {/* MAIN ROW — instant panel (flex-1) + live panel (fixed 420px) */}
        <div className="flex w-full gap-4">
          <InstantPanel
            selectedTierAmount={selectedTier?.amount ?? ''}
            onSearch={handleSearch}
            canSearch={canSearch}
            isConnected={isConnected}
            avgWaitTime={mockStats?.avgWaitTime}
          />

          <LiveDuelPanel duels={mockStats?.duels} />
        </div>
      </main>

      {/* Skill selector — chess/pong, separate queue per game */}
      <section className="px-4 sm:px-8 lg:px-[60px]">
        <SkillSelector
          onNavigate={handleSkillNavigate}
          selectedTierId={selectedTierId}
          disabled={inactiveTierIds.size > 0}
        />
      </section>

      {/* Duel intent — create or join (gameType from skill selector, or 0 for instant) */}
      <section className="mt-6 px-4 sm:px-8 lg:px-[60px]">
        <DuelIntentSection gameType={0} tierId={selectedTierId ?? 1} />
      </section>

      {/* Practice CTA */}
      <section className="mt-3 px-4 sm:px-8 lg:px-[60px]">
        <Link
          href="/practica"
          className={[
            'inline-flex h-[52px] w-full items-center justify-center gap-2',
            'rounded-sm border border-line bg-transparent',
            'font-display text-[14px] font-medium text-text-secondary',
            'hover:bg-surface-elevated hover:text-text-primary',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2',
          ].join(' ')}
        >
          Practicar sin dinero
        </Link>
      </section>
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
