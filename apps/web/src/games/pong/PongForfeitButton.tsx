'use client';

import { Flag } from '@phosphor-icons/react';
import { m } from 'framer-motion';
import { spring } from '@/shared/lib/motion';

interface PongForfeitButtonProps {
  confirmForfeit: boolean;
  onForfeit: () => void;
}

/**
 * Two-step forfeit button: first click arms the confirmation, second click
 * commits the forfeit. UI-only — confirmation timeout lives in PongGame.
 */
export function PongForfeitButton({ confirmForfeit, onForfeit }: PongForfeitButtonProps) {
  return (
    <m.button
      key="forfeit"
      type="button"
      onClick={onForfeit}
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.98 }}
      transition={spring.press}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger/10 px-4 py-2 text-sm font-semibold text-danger"
    >
      <Flag size={16} weight="light" />
      {confirmForfeit ? '¿Seguro?' : 'Rendirse'}
    </m.button>
  );
}
