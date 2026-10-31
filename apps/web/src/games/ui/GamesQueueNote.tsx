'use client';

/**
 * The closing block of the games page (frame 11, "¿Por qué una sola cola?").
 *
 * The frame prints three figures - custody, queue count and house edge - plus a
 * measured average wait. Only two of those survive contact with the code:
 * nothing is in custody and the house takes no cut. The queue count is not the
 * frame's five, and the average wait we could quote is resolution latency, a
 * different measurement, so neither is shown. A number nobody can defend is
 * worse than a blank space on a page about money.
 */

interface GamesQueueNoteProps {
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

export function GamesQueueNote({
  chanceCount,
  skillCount,
  custody,
  houseEdge,
  lowestStake,
}: GamesQueueNoteProps) {
  return (
    <section
      aria-label="Por qué una sola cola"
      className="mt-12 flex flex-col gap-6 rounded-2xl bg-background-surface p-6 lg:p-8"
    >
      <div className="flex max-w-[640px] flex-col gap-2">
        <h2 className="font-display text-[18px] font-semibold text-foreground">
          ¿Por qué una sola cola?
        </h2>
        <p className="font-body text-[12px] leading-relaxed text-text-secondary">
          Los {chanceCount} juegos de azar comparten una sola cola, así que empatan mucho más rápido
          que si cada uno esperara por separado. Los {skillCount} juegos de habilidad tienen la
          suya, porque una partida de tablero no se puede sustituir por otra.
        </p>
      </div>

      <dl className="flex flex-wrap gap-x-10 gap-y-4">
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
