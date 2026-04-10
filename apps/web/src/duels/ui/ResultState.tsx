'use client';

import { ArrowLeft, ArrowSquareOut, ArrowsClockwise } from '@phosphor-icons/react/dist/ssr';
import { motion } from 'framer-motion';
import Link from 'next/link';
import type { DuelResult } from '@/duels/types';
import { DuelPlayerCard } from '@/duels/ui/DuelPlayerCard';
import { cn } from '@/shared/lib/cn';
import { spring } from '@/shared/lib/motion';

interface ResultStateProps {
  result: DuelResult;
  playerAddress: string;
  opponentAddress: string;
  onPlayAgain: () => void;
}

export function ResultState({
  result,
  playerAddress,
  opponentAddress,
  onPlayAgain,
}: ResultStateProps) {
  const isWin = result.outcome === 'win';
  const isDraw = result.outcome === 'draw';

  const playerCardVariant = isDraw ? 'draw' : isWin ? 'winner' : 'loser';
  const opponentCardVariant = isDraw ? 'draw' : isWin ? 'loser' : 'winner';

  return (
    <div className="flex w-full flex-col items-center gap-8">
      {/* Heading */}
      <motion.h1
        initial={isWin ? { opacity: 0, scale: 0.85, y: 16 } : { opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={isWin ? spring.bouncy : spring.smooth}
        aria-live="assertive"
        className={cn(
          'font-display text-[36px] font-bold',
          isWin ? 'text-accent' : isDraw ? 'text-duel-result-draw' : 'text-text-secondary',
        )}
      >
        {isWin ? '¡Ganaste!' : isDraw ? 'Tablas' : 'Perdiste'}
      </motion.h1>

      {/* Cards row */}
      <section className="flex items-center gap-8" aria-label="Resultado del duelo">
        <DuelPlayerCard
          variant={playerCardVariant}
          address={playerAddress}
          label="Tú"
          resultText={result.playerResult}
          isYou={true}
        />

        {/* VS — dimmed on result */}
        <span
          className="font-display text-[32px] font-bold text-border-bright select-none"
          aria-hidden="true"
        >
          VS
        </span>

        <DuelPlayerCard
          variant={opponentCardVariant}
          address={opponentAddress}
          label="Oponente"
          resultText={result.opponentResult}
          isYou={false}
        />
      </section>

      {/* Prize / loss / draw summary */}
      <section className="flex flex-col items-center gap-1.5" aria-label="Resumen del resultado">
        {isWin ? (
          <>
            <motion.p
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...spring.snappy, delay: 0.15 }}
              className="font-mono text-[32px] font-semibold text-duel-result-win"
              aria-label={`Ganaste ${result.prizeAmount} USDC`}
            >
              +{result.prizeAmount} USDC
            </motion.p>
            <p className="font-body text-[14px] text-text-muted">Añadido a tu balance</p>
            <p className="font-body text-[12px] text-text-dimmed">
              Comisión: {result.feeAmount} USDC
            </p>
          </>
        ) : isDraw ? (
          <>
            <motion.p
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...spring.smooth, delay: 0.15 }}
              className="font-mono text-[26px] font-semibold text-duel-result-draw"
              aria-label="Fondos devueltos"
            >
              +0.00 USDC
            </motion.p>
            <p className="font-body text-[14px] text-text-muted">Fondos devueltos a tu balance</p>
          </>
        ) : (
          <>
            <motion.p
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...spring.smooth, delay: 0.15 }}
              className="font-mono text-[26px] font-semibold text-danger"
              aria-label={`Perdiste ${result.entryAmount} USDC`}
            >
              -{result.entryAmount} USDC
            </motion.p>
            <p className="font-body text-[14px] text-text-muted">Deducido de tu balance</p>
          </>
        )}
      </section>

      {/* Action buttons */}
      {/* biome-ignore lint/a11y/useSemanticElements: action button group, not a form fieldset */}
      <div
        className="flex flex-wrap items-center justify-center gap-3"
        role="group"
        aria-label="Acciones"
      >
        {/* Primary: play again */}
        <motion.button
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
          aria-label={isWin || isDraw ? 'Jugar de nuevo' : 'Intentar de nuevo'}
        >
          <ArrowsClockwise size={16} weight="light" aria-hidden="true" />
          {isWin || isDraw ? 'Jugar de nuevo' : 'Intentar de nuevo'}
        </motion.button>

        {/* Secondary: view on-chain — only rendered when txHash is a valid hex */}
        {/^0x[\da-fA-F]{64}$/.test(result.txHash ?? '') && (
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
            aria-label="Ver transacción en Ronin blockchain (abre en nueva pestaña)"
          >
            <ArrowSquareOut size={16} weight="light" aria-hidden="true" />
            Ver on-chain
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
          aria-label="Volver al lobby"
        >
          <ArrowLeft size={14} weight="light" aria-hidden="true" />
          Volver al lobby
        </Link>
      </div>
    </div>
  );
}
