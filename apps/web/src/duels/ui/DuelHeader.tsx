'use client';

import { cn } from '@/shared/lib/cn';
import { useRnsNameForAddress } from '@/wallet/hooks/useRnsNameForAddress';

interface DuelHeaderProps {
  player1Address: `0x${string}`;
  player2Address: `0x${string}`;
  player1Label?: string;
  player2Label?: string;
  className?: string;
}

/**
 * Display both players' names in a vs-layout.
 * Shows RNS .ron names when available, falls back to truncated hex addresses.
 *
 * @security Display-only — addresses are shown, not used for on-chain calls.
 */
export function DuelHeader({
  player1Address,
  player2Address,
  player1Label = 'Jugador 1',
  player2Label = 'Jugador 2',
  className,
}: DuelHeaderProps) {
  return (
    <div
      className={cn('flex items-center justify-between gap-4', className)}
      role="group"
      aria-label="Jugadores del duelo"
    >
      <PlayerName address={player1Address} label={player1Label} side="left" />
      <span className="font-display text-[14px] font-bold text-text-dimmed" aria-hidden="true">
        VS
      </span>
      <PlayerName address={player2Address} label={player2Label} side="right" />
    </div>
  );
}

function PlayerName({
  address,
  label,
  side,
}: {
  address: `0x${string}`;
  label: string;
  side: 'left' | 'right';
}) {
  const { data: rnsName } = useRnsNameForAddress({ address });
  const truncated = `${address.slice(0, 6)}...${address.slice(-4)}`;
  const displayName = rnsName || truncated;

  return (
    <div className={cn('flex flex-col gap-0.5', side === 'right' && 'items-end')}>
      <span className="font-body text-[11px] text-text-dimmed">{label}</span>
      <span className="font-display text-[15px] font-semibold text-foreground" title={address}>
        {displayName}
      </span>
    </div>
  );
}
