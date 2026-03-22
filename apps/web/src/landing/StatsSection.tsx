import { StatsCounter } from '@/landing/StatsCounter';

const STATS = [
  { label: 'Duelos jugados', value: 2450, suffix: '+' },
  { label: 'Jugadores activos', value: 147 },
  { label: 'Prize pool total', value: 48720, prefix: '$' },
];

export function StatsSection() {
  return (
    <section aria-label="Estadísticas de la plataforma" className="py-8">
      <div className="mx-auto max-w-[1400px] px-6">
        <div className="rounded-2xl border border-border-subtle bg-background-subtle py-[18px] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
          <StatsCounter stats={STATS} />
        </div>
      </div>
    </section>
  );
}
