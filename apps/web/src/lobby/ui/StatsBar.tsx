import { ShieldCheck } from '@phosphor-icons/react/dist/ssr';
import { USDCAmount } from '@/shared/ui/USDCAmount';
import type { MockStats } from '@/lobby/data/mock-lobby';

interface StatsBarProps {
  stats: MockStats;
}

export function StatsBar({ stats }: StatsBarProps) {
  return (
    <footer
      className="flex h-[52px] w-full items-center border-t px-[60px]"
      style={{
        backgroundColor: 'var(--stats-bar-bg)',
        borderTopColor: 'var(--stats-bar-border)',
      }}
      aria-label="Estadísticas del jugador (demo)"
    >
      {/* Record */}
      <div className="flex items-center gap-1.5">
        <span className="font-display text-[12px] font-normal text-text-dimmed">
          Tu Récord:
        </span>
        <span className="font-mono text-[12px] font-semibold text-accent">
          {stats.wins}V
        </span>
        <span className="font-mono text-[12px] font-normal text-text-dimmed">–</span>
        <span className="font-mono text-[12px] font-semibold text-danger">
          {stats.losses}D
        </span>
      </div>

      {/* Separator */}
      <div className="mx-10 flex-1" />

      {/* Earnings */}
      <div className="flex items-center gap-1.5">
        <span className="font-display text-[12px] font-normal text-text-dimmed">
          Total Ganado:
        </span>
        <USDCAmount amount={stats.earnings} size="sm" variant="neutral" />
      </div>

      {/* Spacer pushes VRF badge to right */}
      <div className="flex-1" />

      {/* Demo indicator */}
      <span
        className="mr-6 font-display text-[10px] font-normal uppercase tracking-widest text-text-dimmed opacity-50"
        aria-label="Datos de demostración"
      >
        demo
      </span>

      {/* VRF Badge */}
      <div className="flex items-center gap-1.5" aria-label="Verificado por Ronin VRF">
        <ShieldCheck size={13} weight="light" className="text-text-dimmed" />
        <span className="font-display text-[11px] font-normal text-text-dimmed">
          Powered by Ronin VRF
        </span>
      </div>
    </footer>
  );
}
