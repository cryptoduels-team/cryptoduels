'use client';

/**
 * Trust Banner — closing block of the games page (frame 11, trust-banner).
 *
 * The frame shows a horizontal card:
 *   L (vertical, gap 4) — title + explanation
 *   R (gap 28) — data figures
 *
 * Padding: [20, 26], fill: background-surface, stroke: line 1px, radius: r-lg.
 *
 * The frame prints an average wait that the app does not track. We omit it.
 */

interface TrustBannerProps {
  /** How many games share the chance queue. */
  chanceCount: number;
  /** How many games run on their own skill queue. */
  skillCount: number;
  /** Where the funds sit between deposit and payout. */
  custody: string;
  /** The platform's edge over the player. */
  houseEdge: string;
  /** Lowest stake available. */
  lowestStake: string;
}

export function TrustBanner({
  chanceCount,
  skillCount,
  custody,
  houseEdge,
  lowestStake,
}: TrustBannerProps) {
  return (
    <section
      aria-label="Por qué una sola cola"
      className="flex w-full justify-between items-center rounded-xl bg-background-surface border-border p-5"
    >
      {/* L — title + explanation */}
      <div className="flex flex-col gap-1 max-w-[640px]">
        <h2 className="font-display text-[18px] font-semibold text-foreground">
          ¿Por qué una sola cola?
        </h2>
        <p className="font-body text-[12px] leading-relaxed text-text-secondary">
          Los {chanceCount} juegos de azar comparten una sola cola, así que empatan mucho más rápido
          que si cada uno esperara por separado. Los {skillCount} juegos de habilidad tienen la
          suya, porque una partida de tablero no se puede sustituir por otra.
        </p>
      </div>

      {/* R — data figures */}
      <dl className="flex gap-x-8 gap-y-4">
        <Figure label="Custodia" value={custody} />
        <Figure label="Ventaja de casa" value={houseEdge} />
        <Figure label="Apuesta mínima" value={lowestStake} />
      </dl>
    </section>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-[3px]">
      <dt className="font-display text-[8.5px] font-medium uppercase tracking-[0.12em] text-text-muted">
        {label}
      </dt>
      <dd className="font-display text-[15px] font-semibold text-foreground">{value}</dd>
    </div>
  );
}
