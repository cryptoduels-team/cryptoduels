'use client';

import {
  VAULT_INTENT_READ_FRAGMENTS,
  VAULT_READ_FRAGMENTS,
} from '@cryptoduels/shared/constants/vault-abi';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAccount, usePublicClient } from 'wagmi';
import { CHAIN_ID, VAULT_ADDRESS } from '@/contracts/addresses';
import { PlayerDuelPanel } from '@/lobby/ui/PlayerDuelPanel';
import type { IntentStep } from '../machine';
import { useCreateDuelIntent } from '../useCreateDuelIntent';
import { useJoinIntent } from '../useJoinIntent';
import type { JoinIntentInfo } from './JoinIntentPanel';
import { JoinIntentPanel } from './JoinIntentPanel';

// ── Create flow ────────────────────────────────────────────────────────────

/**
 * Renders the create-intent flow: selects a game/tier and fires the create
 * hook. Uses the existing `PlayerDuelPanel`.
 */
function CreateFlow({
  vrfFee,
  gameType,
  tierId,
}: {
  vrfFee: bigint;
  /** Game type chosen by the caller (the lobby owns this selection). */
  gameType: number;
  /** Tier chosen by the caller (the lobby owns this selection). */
  tierId: number;
}) {
  const createIntent = useCreateDuelIntent();

  function handleCreate() {
    createIntent.create(gameType, tierId, vrfFee);
  }

  return (
    <PlayerDuelPanel
      gameType={gameType}
      tierId={tierId}
      step={createIntent.step as IntentStep}
      intentId={createIntent.intentId}
      error={createIntent.error}
      vrfFee={vrfFee}
      onCreate={handleCreate}
      isBusy={createIntent.isBusy}
    />
  );
}

// ── Join flow ──────────────────────────────────────────────────────────────

function JoinFlow({
  intentId,
  vrfFee,
  onBack,
}: {
  intentId: bigint;
  vrfFee: bigint;
  onBack: () => void;
}) {
  const { address } = useAccount();
  const publicClient = usePublicClient({ chainId: CHAIN_ID }) ?? null;
  const [intentInfo, setIntentInfo] = useState<JoinIntentInfo | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const joinIntent = useJoinIntent(intentId, vrfFee);

  // Read the intent once on mount (and when dependencies change).
  // biome-ignore lint/correctness/useExhaustiveDependencies: VAULT_ADDRESS is a module-level constant
  useEffect(() => {
    if (!publicClient || !VAULT_ADDRESS || !address) return;
    const client = publicClient;

    let cancelled = false;
    async function read() {
      try {
        const result = await client.readContract({
          address: VAULT_ADDRESS,
          abi: VAULT_INTENT_READ_FRAGMENTS,
          functionName: 'readDuelIntent',
          args: [intentId],
        });
        if (cancelled) return;

        const [player, amount, expiresAt, tier, gameType, open] = result as unknown as [
          `0x${string}`,
          bigint,
          bigint,
          number,
          number,
          boolean,
        ];

        setIntentInfo({
          player1: player,
          amount,
          expiresAt,
          tier,
          gameType,
          open,
        });
      } catch {
        if (cancelled) return;
        setFetchError('No se pudo leer el intent. Inténtalo de nuevo.');
      }
    }

    read();
    return () => {
      cancelled = true;
    };
  }, [publicClient, VAULT_ADDRESS, address, intentId]);

  function handleJoin() {
    if (!intentInfo) return;
    joinIntent.join(intentInfo);
  }

  if (!intentInfo) {
    return (
      <article className="w-full rounded-3xl border border-border/50 bg-surface-elevated/50 p-6 text-center text-sm text-text-secondary">
        {/* A failed read must say so and offer a way out. Leaving the player on
            "Leyendo intent…" forever is the worst outcome: it looks like the
            platform is working on something it already gave up on. */}
        {fetchError ? (
          <div className="flex flex-col items-center gap-3">
            <p className="text-danger">{fetchError}</p>
            <Link
              href="/lobby"
              className="text-accent underline-offset-2 hover:underline"
              transitionTypes={['slide-in']}
            >
              Volver al lobby
            </Link>
          </div>
        ) : (
          'Leyendo intent…'
        )}
      </article>
    );
  }

  // ── Pre-condition errors (no tx sent) ──────────────────────────────────

  // Intent not open (already cancelled/expired)
  if (!intentInfo.open && !joinIntent.error) {
    return (
      <article
        className="w-full rounded-3xl border border-amber-500/30 bg-amber-500/10 p-5"
        role="alert"
      >
        <p className="text-[14px] text-amber-400">Este intent ya no está abierto.</p>
        <button
          type="button"
          onClick={onBack}
          className="mt-3 text-[13px] text-accent underline-offset-2 hover:underline"
        >
          Volver al lobby
        </button>
      </article>
    );
  }

  // Expired
  const now = BigInt(Math.floor(Date.now() / 1000));
  if (now >= intentInfo.expiresAt && !joinIntent.error) {
    return (
      <article
        className="w-full rounded-3xl border border-amber-500/30 bg-amber-500/10 p-5"
        role="alert"
      >
        <p className="text-[14px] text-amber-400">Este intent ya expiró.</p>
        <button
          type="button"
          onClick={onBack}
          className="mt-3 text-[13px] text-accent underline-offset-2 hover:underline"
        >
          Volver al lobby
        </button>
      </article>
    );
  }

  // Own intent
  if (address && address.toLowerCase() === intentInfo.player1.toLowerCase() && !joinIntent.error) {
    return (
      <article
        className="w-full rounded-3xl border border-amber-500/30 bg-amber-500/10 p-5"
        role="alert"
      >
        <p className="text-[14px] text-amber-400">No puedes unirte a tu propio intent.</p>
        <button
          type="button"
          onClick={onBack}
          className="mt-3 text-[13px] text-accent underline-offset-2 hover:underline"
        >
          Volver al lobby
        </button>
      </article>
    );
  }

  // Show join panel (or the failed error state from the hook)
  return (
    <JoinIntentPanel
      intent={intentInfo}
      intentId={intentId}
      vrfFee={vrfFee}
      error={joinIntent.error}
      isBusy={joinIntent.isBusy}
      onJoin={handleJoin}
    />
  );
}

// ── Section ────────────────────────────────────────────────────────────────

/**
 * Container that wires create-intent and join-intent hooks to their panels.
 *
 * When ?intent=N is present in the URL, renders the join flow for that intent.
 * Otherwise renders the create flow with the existing PlayerDuelPanel.
 *
 * Mounted inside LobbyContentInner below the matchmaking search button.
 */
export function DuelIntentSection({
  gameType = 0,
  tierId = 1,
}: {
  /** Selected game type; defaults to CoinFlip when the caller does not pick. */
  gameType?: number;
  /** Selected tier id; defaults to the entry tier. */
  tierId?: number;
} = {}) {
  const searchParams = useSearchParams();
  const publicClient = usePublicClient({ chainId: CHAIN_ID }) ?? null;
  const [vrfFee, setVrfFee] = useState<bigint>(50_000_000_000_000_000n); // 0.05 RON default
  const [_loaded, setLoaded] = useState(false);

  // Read vrfFeeFallback from the chain once on mount.
  // biome-ignore lint/correctness/useExhaustiveDependencies: VAULT_ADDRESS is a module-level constant
  useEffect(() => {
    if (!publicClient || !VAULT_ADDRESS) return;
    const client = publicClient;

    let cancelled = false;
    async function read() {
      try {
        const result = await client.readContract({
          address: VAULT_ADDRESS,
          abi: VAULT_READ_FRAGMENTS,
          functionName: 'vrfFeeFallback',
        });
        if (cancelled) return;
        const fee = result as unknown as bigint;
        if (fee > 0n) setVrfFee(fee);
      } catch {
        // Fallback to the default 0.05 RON — non-fatal.
      } finally {
        if (!cancelled) setLoaded(true);
      }
    }

    read();
    return () => {
      cancelled = true;
    };
  }, [publicClient, VAULT_ADDRESS]);

  // Check for ?intent= query param.
  const intentParam = searchParams.get('intent');
  let intentId: bigint | undefined;
  try {
    intentId = intentParam ? BigInt(intentParam) : undefined;
  } catch {
    // Invalid numeric param — ignore, treat as no intent.
    intentId = undefined;
  }

  const hasIntent = intentId !== undefined && intentId > 0n;

  return (
    <section
      className="flex w-full flex-col gap-6 lg:w-[520px] lg:shrink-0"
      aria-label="Intents de duelo"
    >
      {hasIntent && intentId ? (
        <JoinFlow intentId={intentId} vrfFee={vrfFee} onBack={() => window.history.back()} />
      ) : (
        <CreateFlow vrfFee={vrfFee} gameType={gameType} tierId={tierId} />
      )}
    </section>
  );
}
