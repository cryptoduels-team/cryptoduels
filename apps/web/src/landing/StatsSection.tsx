export function StatsSection() {
  return (
    <section aria-label="Estadísticas de la plataforma" className="py-8">
      <div className="mx-auto max-w-[1400px] px-6">
        <div className="rounded-2xl border border-border-subtle bg-background-subtle py-[18px] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
          <dl className="flex flex-col divide-y divide-border md:flex-row md:divide-x md:divide-y-0">
            <div className="flex flex-col items-center gap-1 px-8 py-4 md:flex-1 md:py-0">
              <dt className="order-2 text-xs text-text-dimmed">Duelos jugados</dt>
              <dd className="order-1 font-mono text-[22px] font-bold tracking-[-0.5px] text-accent">
                2,450+
              </dd>
            </div>

            <div className="flex flex-col items-center gap-1 px-8 py-4 md:flex-1 md:py-0">
              <dt className="order-2 text-xs text-text-dimmed">Jugadores activos</dt>
              <dd className="order-1 font-mono text-[22px] font-bold tracking-[-0.5px] text-accent">
                147
              </dd>
            </div>

            <div className="flex flex-col items-center gap-1 px-8 py-4 md:flex-1 md:py-0">
              <dt className="order-2 text-xs text-text-dimmed">Prize pool total</dt>
              <dd className="order-1 font-mono text-[22px] font-bold tracking-[-0.5px] text-accent">
                $48,720
              </dd>
            </div>
          </dl>
        </div>
      </div>
    </section>
  );
}
