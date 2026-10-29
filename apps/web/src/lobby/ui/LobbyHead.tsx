'use client';

/**
 * Lobby Head — eyebrow + h1 + subtitle (left) and session stats (right).
 *
 * Layout: horizontal, justify space-between, align end.
 * Left (vertical, gap 10, width 760):
 *   - Eyebrow row: 6×6 brand square radius-1 + "ARENA · TEMPORADA 01" 10px
 *   - h1 "Elige tu entrada."
 *   - Subtitle width 560
 * Right (row, gap 32, align end): three stat blocks (label 8.5px + value 16px)
 *
 * Spec: S1 (Nav), S3 (Body → Head)
 */

export function LobbyHead({
  wins,
  streak,
  volume,
}: {
  wins?: number;
  streak?: number;
  volume?: string;
}) {
  const _hasStats = wins !== undefined && streak !== undefined && volume !== undefined;
  return (
    <div className="flex w-full items-end justify-between gap-6">
      {/* Left: eyebrow + title + subtitle */}
      <div className="flex w-[760px] max-w-full flex-col gap-2.5">
        {/* Eyebrow row: 6×6 brand square + text */}
        <div className="flex items-center gap-2.5">
          <span
            className="inline-block size-[6px] shrink-0 rounded-sm bg-brand"
            aria-hidden="true"
          />
          <span className="font-display text-[10px] font-medium text-text-muted">
            ARENA · TEMPORADA 01
          </span>
        </div>

        <h1 className="font-display text-[32px] font-semibold leading-tight tracking-tight text-text-primary">
          Elige tu entrada.
        </h1>

        <p className="w-[560px] max-w-full text-[13px] leading-relaxed text-text-muted sm:block">
          Un rival real, un bote en escrow y un resultado que puedes verificar. Sin casa, sin
          trampa.
        </p>
        <p className="text-[13px] leading-relaxed text-text-muted sm:hidden">
          Un rival real y un resultado que puedes verificar.
        </p>

        {/* Mobile-only trust note */}
        <p className="hidden text-[12px] font-medium text-text-muted sm:block">
          Sin cargos hasta que haya rival.
        </p>
      </div>

      {/* Right: Session stats */}
      {wins !== undefined && streak !== undefined && volume !== undefined ? (
        <div className="flex flex-col items-end gap-[3px]">
          <StatBlock label="GANADAS" value={String(wins)} />
          <StatBlock label="RACHA" value={String(streak)} />
          <StatBlock label="VOLUMEN" value={volume} />
        </div>
      ) : null}
    </div>
  );
}

function StatBlock({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col items-end">
      <span className="font-display text-[8.5px] font-medium uppercase tracking-[0.1em] text-text-muted">
        {label}
      </span>
      <span className="font-display text-[16px] font-medium leading-none text-text-primary">
        {value}
      </span>
    </div>
  );
}
