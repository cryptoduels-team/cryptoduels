'use client';

import {
  ArrowLeftIcon,
  ArrowSquareOutIcon,
  ArrowsClockwiseIcon,
} from '@phosphor-icons/react/dist/ssr';
import { m } from 'motion/react';
import Link from 'next/link';
import type { DuelResult } from '@/duels/types';
import { ResultNote } from '@/duels/ui/ResultNote';
import { ResultReceipt } from '@/duels/ui/ResultReceipt';
import { ResultStrip } from '@/duels/ui/ResultStrip';
import { cn } from '@/shared/lib/cn';
import { spring } from '@/shared/lib/motion';

interface ResultPanelProps {
  result: DuelResult;
  playerAddress: string;
  opponentAddress: string;
  onPlayAgain: () => void;
  /** Game name for the strip label, e.g. "Coin Flip" or "Dados". */
  gameName: string;
}

/**
 * Shared skeleton for the win (frame 05) and lose (frame 06) result screens.
 *
 * Frame 06 differs only in tone: a dignified loss, not a punitive one.
 * This component takes a `result` prop and lets the color flow from the
 * outcome field rather than duplicating layout between the two screens.
 *
 * Composition (frame 05/06 body, centred vertically):
 *
 * 1. Chip — "DUELO RESUELTO · GANADO / PERDIDO"
 * 2. H1 — "Ganaste." / "Perdiste."
 * 3. Amount — "+19,30 USDC · acreditados" / "−25,00 USDC · cobrados"
 * 4. Result Strip — side TÚ / RIVAL with game result, centre game name
 * 5. Receipt — tx · VRF · block · fee
 * 6. CTAs — play again + withdraw (win only) + view on-chain + lobby
 * 7. Note — context message
 *
 * Non-negotiables:
 * - No invented data (S5). A field the app cannot vouch for is omitted.
 * - Money correctness: amounts from `calculatePrize()` / `DuelResult`, never
 *   recomputed in a component.
 * - Behaviour survives: remix flows, view-on-chain links, forfeit variants
 *   are not deleted to fit the layout.
 */
export function ResultPanel({
  result,
  playerAddress,
  opponentAddress,
  onPlayAgain,
  gameName,
}: ResultPanelProps) {
  const isWin = result.outcome === 'win';
  const hasValidTx = /^0x[\da-fA-F]{64}$/.test(result.txHash ?? '');

  return (
    <div
      className="flex w-full flex-col items-center gap-[18px]"
      aria-live="polite"
      aria-atomic="true"
    >
      {/* 1. Chip */}
      <span
        className={cn(
          'flex h-6 items-center gap-1.5 rounded-full px-[9px]',
          isWin ? 'bg-[#3DDC9714]' : 'bg-[#FF6B7A14]',
        )}
        style={{ stroke: '#FFFFFF12', strokeWidth: 1 }}
      >
        <span
          className={cn('size-1.5 rounded-full', isWin ? 'bg-[#3DDC97]' : 'bg-[#FF6B7A]')}
          aria-hidden="true"
        />
        <span
          className={cn(
            'font-display text-[9.5px] font-medium',
            isWin ? 'text-[#3DDC97]' : 'text-[#FF6B7A]',
          )}
          style={{ letterSpacing: '0.12em' }}
        >
          {isWin ? 'DUELO RESUELTO · GANADO' : 'DUELO RESUELTO · PERDIDO'}
        </span>
      </span>

      {/* 2. H1 */}
      <m.h1
        initial={isWin ? { opacity: 0, scale: 0.85, y: 16 } : { opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={isWin ? spring.bouncy : spring.smooth}
        aria-live="assertive"
        className={cn('font-display text-[74px] font-extrabold leading-none text-foreground')}
      >
        {isWin ? 'Ganaste.' : 'Perdiste.'}
      </m.h1>

      {/* 3. Amount */}
      <div className="flex flex-col items-end gap-3">
        <span
          className={cn(
            'font-mono text-[38px] font-medium leading-none tabular-nums',
            isWin ? 'text-[#3DDC97]' : 'text-[#FF6B7A]',
          )}
        >
          {isWin ? `+${result.prizeAmount}` : `−${result.entryAmount}`}
        </span>
        <span className="font-body text-[11px] text-text-muted">
          {isWin ? 'acreditados en tu saldo' : 'cobrados del bote'}
        </span>
      </div>

      {/* 4. Result Strip */}
      <ResultStrip
        gameName={gameName}
        playerResult={result.playerResult}
        opponentResult={result.opponentResult}
        isWin={isWin}
        playerAddress={playerAddress}
        opponentAddress={opponentAddress}
      />

      {/* 5. Receipt */}
      <ResultReceipt
        txHash={result.txHash}
        feeAmount={result.feeAmount}
        resolutionSource={result.resolutionSource}
      />

      {/* 6. CTAs */}
      <div className="flex w-full flex-col items-center gap-2.5">
        {/* Primary — play again */}
        <m.button
          type="button"
          onClick={onPlayAgain}
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.97 }}
          transition={spring.press}
          className={cn(
            'flex h-13 w-full max-w-[280px] items-center justify-center gap-2 rounded-md',
            'bg-[var(--brand)] px-7 font-display text-[15px] font-semibold text-foreground',
            'hover:bg-[var(--brand-hover)] active:bg-[var(--accent-dark)]',
            'transition-colors',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          )}
          aria-label={`Revancha por ${result.entryAmount} USDC`}
        >
          <ArrowsClockwiseIcon size={16} weight="light" aria-hidden="true" />
          Revancha · {result.entryAmount} USDC
        </m.button>

        {/* Secondary — withdraw (win only) */}
        {isWin && (
          <Link
            href="/wallet/withdraw"
            className={cn(
              'flex h-12 w-full max-w-[280px] items-center justify-center rounded-md',
              'border border-[var(--line-strong)] px-5 font-display text-[15px] font-medium text-text-secondary',
              'hover:text-foreground hover:border-[var(--brand)]',
              'transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] focus-visible:ring-offset-2 focus-visible:ring-offset-background',
            )}
            aria-label="Retirar USDC a tu billetera"
          >
            Retirar USDC
          </Link>
        )}

        {/* Ghost — view on-chain (if valid txHash) */}
        {hasValidTx && (
          <a
            href={`https://app.roninchain.com/tx/${result.txHash}`}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(
              'flex h-12 w-full max-w-[280px] items-center justify-center gap-2 rounded-md',
              'border border-[var(--line-strong)] px-4 font-display text-[15px] font-medium text-text-secondary',
              'hover:text-foreground hover:border-[var(--brand)]',
              'transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] focus-visible:ring-offset-2 focus-visible:ring-offset-background',
            )}
            aria-label="Ver transacción en Ronin blockchain (abre en nueva pestaña)"
          >
            <ArrowSquareOutIcon size={16} weight="light" aria-hidden="true" />
            Ver on-chain
          </a>
        )}

        {/* Ghost — back to lobby */}
        <Link
          href="/lobby"
          className={cn(
            'flex items-center gap-1.5 px-4 py-3 font-body text-[14px] text-text-dimmed',
            'hover:text-text-secondary transition-colors',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] focus-visible:ring-offset-2 focus-visible:ring-offset-background rounded',
          )}
          aria-label="Volver al lobby"
        >
          <ArrowLeftIcon size={14} weight="light" aria-hidden="true" />
          Volver al lobby
        </Link>
      </div>

      {/* 7. Note */}
      <ResultNote isWin={isWin} />
    </div>
  );
}
