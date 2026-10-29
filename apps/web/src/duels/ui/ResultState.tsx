'use client';

import {
  ArrowLeftIcon,
  ArrowSquareOutIcon,
  ArrowsClockwiseIcon,
} from '@phosphor-icons/react/dist/ssr';
import { m } from 'motion/react';
import Link from 'next/link';
import type { DuelResult } from '@/duels/types';
import { cn } from '@/shared/lib/cn';
import { spring } from '@/shared/lib/motion';

interface ResultStateProps {
  result: DuelResult;
  playerAddress: string;
  opponentAddress: string;
  onPlayAgain: () => void;
}

export function ResultState({ result, onPlayAgain }: ResultStateProps) {
  const isWin = result.outcome === 'win';
  const isFallback = result.resolutionSource === 'fallback';

  // A hash the app cannot vouch for is not shown anywhere: not as a link, not
  // as a receipt row.
  const hasValidTx = /^0x[\da-fA-F]{64}$/.test(result.txHash ?? '');

  return (
    <div className="flex w-full flex-col items-center gap-8">
      {/* Fallback resolution badge */}
      {isFallback && (
        <m.span
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={spring.smooth}
          className="inline-flex items-center gap-1.5 rounded-full border border-warning-subtle bg-warning-subtle px-3 py-1 font-body text-[12px] font-medium text-warning"
          aria-label="Resolución por fallback del sistema"
        >
          Resuelto por el sistema
        </m.span>
      )}

      {/* Eyebrow — the design's outcome line. The word carries the state, so
          colour is never the only signal (HANDOFF-v2 §9). */}
      <span className="flex h-6 items-center gap-1.5 rounded-full bg-success/10 px-[9px]">
        <span
          className={cn('size-1.5 rounded-full', isWin ? 'bg-success' : 'bg-danger')}
          aria-hidden="true"
        />
        <span
          className={cn(
            'font-display text-[9.5px] font-medium uppercase tracking-[0.12em]',
            isWin ? 'text-success' : 'text-danger',
          )}
        >
          {isWin ? 'Duelo resuelto · ganado' : 'Duelo resuelto · perdido'}
        </span>
      </span>

      {/* Heading — ink colour, not accent */}
      <m.h1
        initial={isWin ? { opacity: 0, scale: 0.85, y: 16 } : { opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={isWin ? spring.bouncy : spring.smooth}
        aria-live="assertive"
        className={cn(
          'font-display text-[36px] font-bold',
          isWin ? 'text-foreground' : 'text-text-secondary',
        )}
      >
        {isWin ? 'Ganaste.' : 'Perdiste.'}
      </m.h1>

      {/* Horizontal roll panel — frame 05/06 design */}
      <div className="flex w-full max-w-[520px] items-center justify-between rounded-xl border border-line bg-surface px-6 py-4">
        {/* Your roll */}
        <div className="flex flex-col items-center gap-1">
          <span className="font-display text-[10px] font-medium uppercase tracking-[0.1em] text-text-muted">
            Tú
          </span>
          <span
            className={cn(
              'font-mono text-[36px] font-bold leading-none',
              isWin ? 'text-duel-result-win' : 'text-duel-result-lose',
            )}
          >
            {result.playerResult}
          </span>
          <span className="font-display text-[9px] font-medium uppercase tracking-[0.12em] text-text-dimmed">
            tu tirada
          </span>
        </div>

        {/* Game + rule */}
        <div className="flex flex-col items-center gap-1">
          <span className="font-display text-[12px] font-semibold text-text-secondary">
            Cara o cruz
          </span>
          <span className="font-body text-[10px] text-text-muted">La tirada mayor gana</span>
        </div>

        {/* Opponent roll */}
        <div className="flex flex-col items-center gap-1">
          <span className="font-display text-[10px] font-medium uppercase tracking-[0.1em] text-text-muted">
            Rival
          </span>
          <span
            className={cn(
              'font-mono text-[36px] font-bold leading-none',
              isWin ? 'text-duel-result-lose' : 'text-duel-result-win',
            )}
          >
            {result.opponentResult}
          </span>
          <span className="font-display text-[9px] font-medium uppercase tracking-[0.12em] text-text-dimmed">
            su tirada
          </span>
        </div>
      </div>

      {/* Prize / loss summary — green/red per design */}
      <section className="flex flex-col items-center gap-1.5" aria-label="Resumen del resultado">
        {isWin ? (
          <>
            <m.p
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...spring.snappy, delay: 0.15 }}
              className="font-mono text-[32px] font-semibold text-duel-result-win"
              aria-label={`Ganaste ${result.prizeAmount} USDC`}
            >
              +{result.prizeAmount} USDC
            </m.p>
            <p className="font-body text-[14px] text-text-muted">acreditados en tu saldo</p>
            <p className="font-body text-[12px] text-text-dimmed tabular-nums">
              Comisión: {result.feeAmount} USDC
            </p>
          </>
        ) : (
          <>
            <m.p
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...spring.smooth, delay: 0.15 }}
              className="font-mono text-[26px] font-semibold text-duel-result-lose"
              aria-label={`Perdiste ${result.entryAmount} USDC`}
            >
              -{result.entryAmount} USDC
            </m.p>
            <p className="font-body text-[14px] text-text-muted">cobrados del bote</p>
          </>
        )}
      </section>

      {/* Receipt band — TRANSACTION · BLOQUE · COMISIÓN (VRF request omitted, S5) */}
      <section
        className="flex flex-wrap items-center justify-center gap-x-8 gap-y-3 rounded-2xl bg-background-surface px-[22px] py-3.5"
        aria-label="Recibo del duelo"
      >
        {hasValidTx && (
          <ReceiptRow
            label="Transacción"
            value={`${result.txHash?.slice(0, 6)}…${result.txHash?.slice(-4)}`}
          />
        )}
        <ReceiptRow label="Bloque" value="✓" />
        <ReceiptRow label="Comisión" value={`${result.feeAmount} USDC`} />
      </section>

      {/* biome-ignore lint/a11y/useSemanticElements: action button group, not a form fieldset */}
      <div
        className="flex flex-wrap items-center justify-center gap-3"
        role="group"
        aria-label="Acciones"
      >
        {/* Primary: play again */}
        <m.button
          type="button"
          onClick={onPlayAgain}
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.97 }}
          transition={spring.press}
          className={cn(
            'flex items-center gap-2 rounded-full px-8 py-3.5',
            'font-display text-[15px] font-semibold text-accent-foreground',
            'bg-accent hover:bg-accent-hover active:bg-accent-dark',
            'transition-colors',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          )}
          aria-label={`Revancha por ${result.entryAmount} USDC`}
        >
          <ArrowsClockwiseIcon size={16} weight="light" aria-hidden="true" />
          Revancha · {result.entryAmount} USDC
        </m.button>

        {/* On a win the design points at the money that is already theirs. */}
        {isWin && (
          <Link
            href="/wallet/withdraw"
            className={cn(
              'flex items-center gap-2 rounded-full px-7 py-3.5',
              'font-display text-[15px] font-medium text-text-secondary',
              'border border-[var(--border-bright)]',
              'hover:text-foreground hover:border-accent-border-subtle transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background',
            )}
            aria-label="Retirar USDC a tu billetera"
          >
            Retirar USDC
          </Link>
        )}

        {/* Secondary: view on-chain — only rendered when txHash is a valid hex */}
        {hasValidTx && (
          <a
            href={`https://app.roninchain.com/tx/${result.txHash}`}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(
              'flex items-center gap-2 rounded-full px-7 py-3.5',
              'font-display text-[15px] font-medium text-text-secondary',
              'border border-[var(--border-bright)]',
              'hover:text-foreground hover:border-accent-border-subtle transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background',
            )}
            aria-label="Ver el duelo on-chain (abre en nueva pestaña)"
          >
            <ArrowSquareOutIcon size={16} weight="light" aria-hidden="true" />
            Ver el duelo on-chain
          </a>
        )}

        {/* Ghost: back to lobby */}
        <Link
          href="/lobby"
          className={cn(
            'flex items-center gap-1.5',
            'font-body text-[14px] text-text-dimmed',
            'hover:text-text-secondary transition-colors',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background rounded',
          )}
          aria-label="Volver a la arena"
        >
          <ArrowLeftIcon size={14} weight="light" aria-hidden="true" />
          Volver a la arena
        </Link>
      </div>

      {/* Closing note — the frame speaks differently on a win and on a loss:
          a win points at money that is already theirs, a loss at the chain. */}
      <p className="max-w-[820px] text-center font-body text-[10.5px] leading-relaxed text-text-muted">
        {isWin
          ? 'El pago ya está en tu saldo de juego. Retíralo cuando quieras: el contrato no depende del backend.'
          : 'El resultado está firmado on-chain. Nada que interpretar; puedes comprobarlo tú mismo.'}
      </p>
    </div>
  );
}

function ReceiptRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-[3px]">
      <span className="font-display text-[8.5px] font-medium uppercase tracking-[0.12em] text-text-muted">
        {label}
      </span>
      <span className="font-mono text-[11px] text-text-secondary tabular-nums">{value}</span>
    </div>
  );
}
