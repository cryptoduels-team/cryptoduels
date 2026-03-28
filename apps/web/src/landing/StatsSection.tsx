import { StatsCounter } from '@/landing/LandingAnimations';

const STATS = [
  { label: 'Duelos jugados (demo)', value: 2450, suffix: '+' },
  { label: 'Jugadores activos (demo)', value: 147 },
  { label: 'Premio acumulado (demo)', value: 48720, prefix: '$' },
];

export function StatsSection() {
  return (
    <section aria-label="Estadísticas de demostración" className="content-deferred py-8">
      <div className="mx-auto max-w-[1400px] px-6">
        <div className="rounded-2xl border border-border-subtle bg-background-subtle py-[18px] shadow-[var(--shadow-inner)]">
          <StatsCounter stats={STATS} />
        </div>
      </div>
    </section>
  );
}
