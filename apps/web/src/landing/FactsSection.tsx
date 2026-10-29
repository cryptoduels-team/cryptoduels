/**
 * FactsSection — scale facts for the landing transparency section (frame 15).
 *
 * Static copy describing architectural guarantees (in-memory queues,
 * authoritative worker, idempotent settlement).
 */

const FACTS = [
  {
    number: '01',
    title: 'Colas en memoria, coordinadas por Redis',
    description:
      'Miles de jugadores esperando a la vez no significa esperar más: el emparejamiento es una operación de milisegundos, no una consulta a base de datos.',
  },
  {
    number: '02',
    title: 'Un solo dueño por duelo',
    description:
      'El worker autoritativo evita dobles liquidaciones. Si dos procesos discrepan, ninguno paga: se verifican contra el contrato.',
  },
  {
    number: '03',
    title: 'Liquidación idempotente',
    description:
      'Si el VRF tarda o un callback se pierde, el sistema reintenta con la misma clave. El dinero se mueve una sola vez.',
  },
];

/**
 * Scale / facts card — dark card with numbered architectural guarantees.
 * Part of frame 15 (landing: transparencia, sección 05).
 */
export function FactsSection() {
  return (
    <section
      id="facts"
      aria-label="Escala"
      className="flex w-full flex-col gap-6 rounded-xl border-0 bg-ink-950 px-10 py-[40px]"
    >
      {/* Header */}
      <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
        <div className="flex max-w-[700px] flex-col gap-2">
          <span className="text-[10px] font-normal text-brand">05 / ESCALA</span>
          <h3 className="font-display text-[30px] font-bold leading-tight tracking-tight text-text-primary">
            Preparado para la avalancha.
          </h3>
        </div>
        <p className="max-w-sm text-[11.5px] font-normal text-text-muted">
          La misma arquitectura para 50 jugadores que para 50.000.
        </p>
      </div>

      {/* Facts */}
      <div className="mt-8 grid grid-cols-1 gap-x-8 gap-y-6 md:grid-cols-3">
        {FACTS.map((fact) => (
          <div key={fact.number} className="flex flex-col gap-2">
            <span className="text-[9.5px] font-normal text-brand">{fact.number}</span>
            <span className="text-[15px] font-semibold leading-tight text-text-primary">
              {fact.title}
            </span>
            <p className="text-[11px] font-normal leading-relaxed text-text-muted">
              {fact.description}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
