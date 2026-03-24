'use client';

import { ArrowRight } from '@phosphor-icons/react/dist/ssr';

interface SearchButtonProps {
  disabled: boolean;
  onClick: () => void;
}

export function SearchButton({ disabled, onClick }: SearchButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-label="Buscar oponente"
      className="flex h-[52px] w-full items-center justify-center gap-2.5 rounded-full bg-accent px-6 font-display text-[16px] font-semibold text-accent-foreground transition-all duration-200 hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span>Buscar oponente</span>
      <div
        className="flex h-[30px] w-[30px] items-center justify-center rounded-full bg-accent-foreground/20"
        aria-hidden="true"
      >
        <ArrowRight size={14} weight="bold" className="text-accent-foreground" />
      </div>
    </button>
  );
}
