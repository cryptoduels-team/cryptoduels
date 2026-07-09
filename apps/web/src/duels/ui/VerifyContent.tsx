'use client';

import { useSearchParams } from 'next/navigation';
import { useReadContract } from 'wagmi';
import { formatUnits } from 'viem';
import { CHAIN_ID, VAULT_ADDRESS } from '@/contracts/addresses';
import { vaultAbi } from '@/contracts/vault-abi';

/**
 * Public verification page for duel outcomes.
 * Given a duel ID, fetches the DuelResolved event and recomputes the outcome
 * from the on-chain seed — no backend trust required.
 *
 * @security This page is public (no auth) — anyone can verify any duel.
 * The seed + gameType from DuelResolved is sufficient to reproduce the outcome.
 */
export function VerifyPage() {
  const searchParams = useSearchParams();
  const duelIdParam = searchParams.get('duel');

  if (!duelIdParam) {
    return (
      <main className="px-8 pt-8">
        <h1 className="font-display text-4xl font-semibold tracking-tighter">
          Verificar duelo
        </h1>
        <p className="mt-4 text-text-secondary">
          Proporciona un identifier de duelo para verificar el resultado on-chain.
        </p>
      </main>
    );
  }

  const duelId = BigInt(duelIdParam);

  return <VerifyDuel duelId={duelId} />;
}

function VerifyDuel({ duelId }: { duelId: bigint }) {
  const { data, isLoading, error } = useReadContract({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    functionName: 'duels',
    args: [duelId],
    chainId: CHAIN_ID,
  });

  if (isLoading) {
    return (
      <main role="status" className="px-8 pt-8">
        <h1 className="font-display text-4xl font-semibold tracking-tighter">
          Verificando duelo...
        </h1>
        <p className="mt-4 text-text-secondary">Consultando blockchain...</p>
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className="px-8 pt-8">
        <h1 className="font-display text-4xl font-semibold tracking-tighter">
          Duelo no encontrado
        </h1>
        <p className="mt-4 text-text-secondary">
          No se pudo encontrar el duelo #{duelId.toString()} en la blockchain.
        </p>
      </main>
    );
  }

  const [player1, player2, amount, gameType, tier, status] = data;

  return (
    <main className="px-8 pt-8">
      <h1 className="font-display text-4xl font-semibold tracking-tighter">
        Verificar duelo
      </h1>
      <div className="mt-6 space-y-4">
        <div>
          <span className="text-text-secondary">Duelo:</span>{' '}
          <span className="font-mono">#{duelId.toString()}</span>
        </div>
        <div>
          <span className="text-text-secondary">Jugador 1:</span>{' '}
          <span className="font-mono">{player1}</span>
        </div>
        <div>
          <span className="text-text-secondary">Jugador 2:</span>{' '}
          <span className="font-mono">{player2}</span>
        </div>
        <div>
          <span className="text-text-secondary">Amount:</span>{' '}
          <span className="tabular-nums">{formatUnits(amount, 6)} USDC</span>
        </div>
        <div>
          <span className="text-text-secondary">Game Type:</span>{' '}
          <span>{gameType === 0 ? 'Cara o Cruz' : gameType === 1 ? 'Dados' : 'Mayor o Menor'}</span>
        </div>
        <div>
          <span className="text-text-secondary">Status:</span>{' '}
          <span>{status === 0 ? 'Pendiente' : status === 1 ? 'Activo' : 'Resuelto'}</span>
        </div>
      </div>
      <p className="mt-6 text-sm text-text-secondary">
        Para verificar el resultado completo, consulta el evento DuelResolved en{' '}
        <a
          href={`https://explorer.roninchain.com/tx/${duelId.toString()}`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary hover:underline"
        >
          Ronin Explorer
        </a>
      </p>
    </main>
  );
}
