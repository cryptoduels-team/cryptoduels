'use client';

import { m } from 'motion/react';
import { spring } from '@/shared/lib/motion';

interface SearchButtonProps {
  disabled: boolean;
  onClick: () => void;
  label?: string;
}

export function SearchButton({ disabled, onClick, label = 'Buscar oponente' }: SearchButtonProps) {
  return (
    <m.button
      type="button"
      disabled={disabled}
      onClick={onClick}
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.97 }}
      transition={spring.press}
      className="flex h-[52px] w-full items-center justify-center rounded-full bg-accent px-6 font-display text-[16px] font-semibold text-accent-foreground transition-colors duration-[var(--motion-interaction)] hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span>{label}</span>
    </m.button>
  );
}
