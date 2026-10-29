/**
 * HeroTicket — static illustration of a player ticket card for the landing hero.
 *
 * This is a product illustration, not real user data. Mock values (RNS names,
 * scores) look like design mockups and must never be wired to live values.
 */

import { DiceFiveIcon } from '@phosphor-icons/react/dist/ssr';

// Dots pattern — simulates performance / resolution progress.
const DOTS = 44;

function Dot() {
  return <span className="inline-block h-[1px] w-[12px] shrink-0 rounded-sm bg-line-strong" />;
}

export function HeroTicket() {
  return (
    <div
      className="flex w-full flex-col rounded-2xl border border-black/20 bg-ink-950"
      aria-hidden="true"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-6 pb-4 pt-[18px]">
        <div className="flex items-center gap-2.5">
          <DiceFiveIcon
            size={15}
            weight="light"
            className="text-text-secondary"
            aria-hidden="true"
          />
          <span className="text-[10px] font-normal text-text-secondary uppercase tracking-wide">
            DADOS
          </span>
          <span className="flex h-6 items-center rounded-full border border-white/[0.08] bg-white/[0.04] px-2 text-[10px] font-medium text-text-secondary">
            TIER $5
          </span>
        </div>

        <span className="flex h-6 items-center gap-1.5 rounded-full bg-success/10 px-2.5">
          <span className="inline-block h-[5px] w-[5px] rounded-full bg-win" aria-hidden="true" />
          <span className="text-[9px] font-normal text-win uppercase">RESUELTO</span>
        </span>
      </div>

      {/* Performance dots */}
      <div className="relative flex h-[17px] items-center justify-center px-6">
        <div className="flex w-full items-center">
          {Array.from({ length: DOTS }).map((_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: static dots never reorder
            <Dot key={`dot-${i}`} />
          ))}
        </div>
        {/* Neutral avatar placeholders */}
        <span className="absolute left-1/2 top-1/2 size-[18px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-background" />
      </div>

      {/* Player A (winner) */}
      <div className="flex items-center justify-between border-b border-line bg-success/5 px-6 py-[15px]">
        <div className="flex items-center gap-2.5">
          <span
            className="flex size-9 items-center justify-center rounded-full border border-win bg-ink-700"
            aria-hidden="true"
          />
          <span className="text-[13px] font-medium text-text-secondary">kaito.ron</span>
        </div>
        <span className="text-[34px] font-medium leading-none text-text-primary">5</span>
      </div>

      {/* Player B (loser) */}
      <div className="flex items-center justify-between px-6 py-[15px]">
        <div className="flex items-center gap-2.5">
          <span
            className="flex size-9 items-center justify-center rounded-full border border-line-strong bg-ink-700"
            aria-hidden="true"
          />
          <span className="text-[13px] font-medium text-text-muted">sin-nombre</span>
        </div>
        <span className="text-[34px] font-medium leading-none text-text-muted">3</span>
      </div>

      {/* Footer — escrow + prize */}
      <div className="flex items-center justify-between bg-hero-ticket-veil/60 px-6 py-[14px]">
        <div className="flex flex-col gap-[3px]">
          <span className="text-[8px] font-normal uppercase tracking-wider text-text-muted">
            BOTE EN ESCROW
          </span>
          <span className="text-[15px] font-medium leading-none text-text-primary">10,00 USDC</span>
        </div>
        <div className="flex flex-col gap-[3px]">
          <span className="text-[8px] font-normal uppercase tracking-wider text-text-muted">
            EL GANADOR RECIBE
          </span>
          <span className="text-[15px] font-medium leading-none text-win">+9,60 USDC</span>
        </div>
      </div>
    </div>
  );
}
