'use client';

import { HandshakeIcon } from '@phosphor-icons/react';
import { m } from 'motion/react';
import { spring } from '@/shared/lib/motion';

interface ChessControlsProps {
  drawOffered: boolean;
  opponentOfferedDraw: boolean;
  isMockMode: boolean;
  onOfferDraw: () => void;
  onAcceptDraw: () => void;
}

/**
 * Draw-offer controls below the chessboard.
 *
 * Extracted from ChessGame to keep the host component under the
 * react-doctor `no-giant-component` threshold.
 *
 * There is no resign control: CryptoDuels has no voluntary concession.
 */
export function ChessControls({
  drawOffered,
  opponentOfferedDraw,
  isMockMode,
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
