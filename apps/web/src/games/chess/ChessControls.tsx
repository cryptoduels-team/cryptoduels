'use client';

import { FlagIcon, HandshakeIcon } from '@phosphor-icons/react';
import { m } from 'motion/react';
import { spring } from '@/shared/lib/motion';

interface ChessControlsProps {
  confirmResign: boolean;
  drawOffered: boolean;
  opponentOfferedDraw: boolean;
  isMockMode: boolean;
  onResign: () => void;
  onOfferDraw: () => void;
  onAcceptDraw: () => void;
}

/**
 * Resign + draw-offer controls below the chessboard.
 *
 * Extracted from ChessGame to keep the host component under the
 * react-doctor `no-giant-component` threshold and to keep the
 * "click once to arm, click twice to commit" UX flow co-located.
 */
export function ChessControls({
  confirmResign,
  drawOffered,
  opponentOfferedDraw,
  isMockMode,
  onResign,
  onOfferDraw,
  onAcceptDraw,
}: ChessControlsProps) {
  return (
    <m.div
      key="controls"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="flex items-center gap-3 w-full max-w-[440px]"
    >
      <m.button
        type="button"
        whileHover={{ scale: 1.03 }}
        whileTap={{ scale: 0.97 }}
        transition={spring.press}
        onClick={onResign}
        className={`flex-1 flex items-center justify-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors ${
          confirmResign
            ? 'border-danger bg-danger/10 text-danger'
            : 'border-border-default text-text-muted hover:text-text-primary hover:border-border-hover'
        }`}
        aria-label={confirmResign ? 'Confirmar rendición' : 'Rendirse'}
      >
        <FlagIcon size={16} weight="light" />
        {confirmResign ? 'Confirmar' : 'Rendirse'}
      </m.button>

      {opponentOfferedDraw && !isMockMode ? (
        <m.button
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.97 }}
          transition={spring.press}
          onClick={onAcceptDraw}
          className="flex-1 flex items-center justify-center gap-2 rounded-lg border border-accent bg-accent/10 text-accent px-4 py-2 text-sm font-medium transition-colors"
          aria-label="Aceptar tablas"
        >
          <HandshakeIcon size={16} weight="light" />
          Aceptar tablas
        </m.button>
      ) : (
        <m.button
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.97 }}
          transition={spring.press}
          onClick={onOfferDraw}
          disabled={drawOffered}
          className={`flex-1 flex items-center justify-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors ${
            drawOffered
              ? 'border-border-default text-text-dimmed cursor-not-allowed opacity-50'
              : 'border-border-default text-text-muted hover:text-text-primary hover:border-border-hover'
          }`}
          aria-label={drawOffered ? 'Tablas ofrecidas' : 'Ofrecer tablas'}
        >
          <HandshakeIcon size={16} weight="light" />
          {drawOffered ? 'Tablas ofrecidas...' : 'Ofrecer tablas'}
        </m.button>
      )}
    </m.div>
  );
}
