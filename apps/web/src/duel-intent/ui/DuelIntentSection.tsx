'use client';

import {
  VAULT_INTENT_READ_FRAGMENTS,
  VAULT_READ_FRAGMENTS,
} from '@cryptoduels/shared/constants/vault-abi';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { usePublicClient, useReadContract } from 'wagmi';
import { CHAIN_ID, VAULT_ADDRESS } from '@/contracts/addresses';
import { MOCK_TIERS } from '@/lobby/data/lobby-types';
import { PlayerDuelPanel } from '@/lobby/ui/PlayerDuelPanel';
import { useWallet } from '@/wallet/context/WalletContext';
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
function CreateFlow({ vrfFee }: { vrfFee: bigint | undefined }) {
  const createIntent = useCreateDuelIntent();
  const [selectedGameType, _setSelectedGameType] = useState<number>(0); // CoinFlip default
  const [selectedTierId, _setSelectedTierId] = useState<number>(1);

  const _tier = MOCK_TIERS.find((t) => t.id === selectedTierId) ?? MOCK_TIERS[0];

  function handleCreate() {
    createIntent.create(selectedGameType, selectedTierId);
  }

  return (
    <PlayerDuelPanel
      gameType={selectedGameType}
      tierId={selectedTierId}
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
  vrfFee: bigint | undefined;
  onBack: () => void;
}) {
  const { address } = useWallet();
  const publicClient = usePublicClient({ chainId: CHAIN_ID }) ?? null;
  const [intentInfo, setIntentInfo] = useState<JoinIntentInfo | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const joinIntent = useJoinIntent(intentId, vrfFee);

  // Read the intent once on mount (and when dependencies change).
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
  }, [publicClient, address, intentId]);

  function handleJoin() {
    if (!intentInfo) return;
    joinIntent.join(intentInfo);
  }

  // A failed read used to leave this panel on "Leyendo intent…" forever, with
  // the message stored in state and never rendered.
  if (fetchError && !intentInfo) {
    return (
      <article
        className="w-full rounded-3xl border border-amber-500/30 bg-amber-500/10 p-5"
        role="alert"
      >
        <p className="text-[14px] text-amber-400">{fetchError}</p>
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

  if (!intentInfo) {
    return (
      <article className="w-full rounded-3xl border border-border/50 bg-surface-elevated/50 p-6 text-center text-sm text-text-secondary">
        Leyendo intent…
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
export function DuelIntentSection() {
  const searchParams = useSearchParams();
  // Read the fee through wagmi's query layer rather than a one-shot effect.
  // The effect ran once on mount, so a tab opened before a governance change
  // kept quoting the stale price for as long as it stayed open — which is
  // exactly how a 0.05 price stayed on screen after the chain moved to 0.01.
  // Undefined now means unknown, and the panels render a dash instead of a
  // hardcoded guess.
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
      // The global default is false, so this option is what makes the fix work.
      // 'always' ignores staleness: coming back to the tab is exactly when a
      // governance change would otherwise be quoted at the old price.
      refetchOnWindowFocus: 'always',
      retry: 2,
    },
  });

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
      {feeReadFailed && (
        <article
          role="alert"
          className="w-full rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4"
        >
          <p className="text-[13px] text-amber-400">
            No se pudo leer la comisión de azar. Sin ese dato no se puede unir a un duelo de azar.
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

      {hasIntent && intentId ? (
        <JoinFlow intentId={intentId} vrfFee={vrfFee} onBack={() => window.history.back()} />
      ) : (
        <CreateFlow vrfFee={vrfFee} />
      )}
    </section>
  );
}
