import {
  ArrowsDownUpIcon,
  CrownIcon,
  DiceFiveIcon,
  GameControllerIcon,
  LightningIcon,
  ScissorsIcon,
  TimerIcon,
} from '@phosphor-icons/react/dist/ssr';
import type { ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';
import { EyebrowBadge } from '@/shared/ui/EyebrowBadge';

interface GameCardProps {
  icon: ReactNode;
  title: string;
  description: string;
  duration: string;
  comingSoon?: boolean;
}

function GameCard({ icon, title, description, duration, comingSoon = false }: GameCardProps) {
  return (
    <div className="game-card-item flex flex-col gap-3 rounded-md border border-border bg-background-subtle p-5 shadow-[var(--shadow-inner)]">
      {comingSoon && (
        <span className="self-end rounded-full border border-border bg-background-subtle px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-text-dimmed">
          Próximamente
        </span>
      )}

      <div className="flex items-start gap-5">
        {/* Icon wrap */}
        <div
          className={cn(
            'flex size-12 shrink-0 items-center justify-center rounded-md bg-accent/[0.08] text-accent',
            comingSoon && 'opacity-70',
          )}
        >
          {icon}
        </div>

        <div className="flex flex-col gap-2.5 min-w-0">
          <h3 className="font-display text-[22px] font-semibold leading-none tracking-[-0.3px] text-foreground">
            {title}
          </h3>
          <p className="text-sm leading-relaxed text-text-muted">{description}</p>

          <div className="flex items-center gap-2">
            <TimerIcon size={13} weight="light" className="text-text-dimmed" aria-hidden="true" />
            <span className="font-mono text-xs text-text-dimmed">{duration}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function GamesSection() {
  return (
    <section className="py-24" aria-labelledby="games-heading" id="juegos">
      <div className="mx-auto max-w-[1280px] px-6">
        {/* Header */}
        <div className="mb-12 flex flex-col gap-3">
          <EyebrowBadge>01 / Los juegos</EyebrowBadge>
          <h2
            id="games-heading"
            className="font-display text-[clamp(1.75rem,3.5vw,2.625rem)] font-semibold tracking-[-0.025em] text-foreground"
          >
            Seis formas de ganar. Una sola regla.
          </h2>
          <p className="max-w-[640px] text-base leading-relaxed text-text-secondary">
            Cuatro juegos de azar verificable y dos de habilidad. Siempre contra otra persona: la
            plataforma nunca juega contra ti.
          </p>
          <span className="self-end text-[10px] font-medium uppercase tracking-wider text-accent/60">
            Sin ventaja de casa · Colas separadas por familia
          </span>
        </div>

        {/* 2×3 grid of game cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <GameCard
            icon={<LightningIcon size={22} weight="light" aria-hidden="true" />}
            title="Cara o cruz"
            description="El VRF decide; 50/50 exacto."
            duration="≈ 8 s · desde $1"
          />

          <GameCard
            icon={<DiceFiveIcon size={22} weight="light" aria-hidden="true" />}
            title="Dados"
            description="Dos tiradas distintas. La más alta gana el bote."
            duration="≈ 9 s · desde $1"
          />

          <GameCard
            icon={<ArrowsDownUpIcon size={22} weight="light" aria-hidden="true" />}
            title="Mayor o menor"
            description="Números de 0 a 99, sin empates posibles."
            duration="≈ 8 s · desde $1"
          />

          <GameCard
            icon={<ScissorsIcon size={22} weight="light" aria-hidden="true" />}
            title="Piedra, papel o tijera"
            description="Elección simultánea dentro de 10 s."
            duration="≈ 8 s · desde $1"
          />

          <GameCard
            icon={<CrownIcon size={22} weight="light" aria-hidden="true" />}
            title="Ajedrez"
            description="El tablero decide. Anti-cheat y validación por el worker."
            duration="5-15 min · reloj 5+"
            comingSoon
          />

          <GameCard
            icon={<GameControllerIcon size={22} weight="light" aria-hidden="true" />}
            title="Pong"
            description="Netcode autoritativo. Próximamente en la arena."
            duration="Próximamente"
            comingSoon
          />
        </div>
      </div>
    </section>
  );
}
