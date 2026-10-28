import {
  ArrowsDownUpIcon,
  CoinVerticalIcon,
  CrownIcon,
  DiceFiveIcon,
  GameControllerIcon,
  LightningIcon,
  ScissorsIcon,
  TimerIcon,
} from '@phosphor-icons/react/dist/ssr';
import type { ReactNode } from 'react';
import { ScrollReveal } from '@/landing/ScrollReveal';
import { cn } from '@/shared/lib/cn';
import { EyebrowBadge } from '@/shared/ui/EyebrowBadge';

interface GameCardProps {
  icon: ReactNode;
  title: string;
  description: string;
  duration: string;
  align: 'left' | 'right';
  comingSoon?: boolean;
  children?: ReactNode;
}

function GameCard({
  icon,
  title,
  description,
  duration,
  align,
  comingSoon = false,
  children,
}: GameCardProps) {
  return (
    <div className={cn('game-card-item max-w-2xl', align === 'right' && 'ml-auto')}>
      {/* Outer bezel */}
      <div className="rounded-2xl border border-border bg-background-subtle p-1.5">
        {/* Inner bezel */}
        <div className="relative rounded-2xl border border-border-subtle bg-background-subtle px-[18px] py-4 shadow-[var(--shadow-inner)]">
          {comingSoon && (
            <span className="absolute right-3 top-3 rounded-full border border-border bg-background-subtle px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-text-dimmed">
              Próximamente
            </span>
          )}

          <div className="flex items-start gap-5">
            {/* Icon wrap */}
            {/* Attenuate the visual only: whole-card opacity pushes text below WCAG AA. */}
            <div
              className={cn(
                'flex size-12 shrink-0 items-center justify-center rounded-xl bg-accent/[0.08] text-accent',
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

              {children}

              <div className="flex items-center gap-2">
                <TimerIcon
                  size={13}
                  weight="light"
                  className="text-text-dimmed"
                  aria-hidden="true"
                />
                <span className="font-mono text-xs text-text-dimmed">{duration}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function MiniGameBadges() {
  const games = [
    { icon: CoinVerticalIcon, label: 'Cara o cruz' },
    { icon: DiceFiveIcon, label: 'Dados' },
    { icon: ArrowsDownUpIcon, label: 'Mayor/menor' },
    { icon: ScissorsIcon, label: 'Piedra, papel o tijera' },
  ];

  return (
    <div className="flex flex-wrap gap-2">
      {games.map(({ icon: Icon, label }) => (
        <span
          key={label}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background-subtle px-2.5 py-1 text-xs text-text-muted"
        >
          <Icon size={14} weight="light" aria-hidden="true" />
          {label}
        </span>
      ))}
    </div>
  );
}

export function GamesSection() {
  return (
    <section className="py-24" aria-labelledby="games-heading" id="juegos">
      <div className="mx-auto max-w-[1280px] px-6">
        {/* Header */}
        <div className="mb-12 flex flex-col gap-3">
          <EyebrowBadge>Los juegos</EyebrowBadge>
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

        {/* Zig-zag cards */}
        <ScrollReveal
          className="flex flex-col gap-4"
          staggerSelector=".game-card-item"
          stagger={0.2}
        >
          <GameCard
            align="left"
            icon={<LightningIcon size={22} weight="light" aria-hidden="true" />}
            title="Azar verificable"
            description="Cara o cruz, dados, mayor/menor y piedra, papel o tijera. Comparten una sola cola y el servidor asigna el juego al emparejarte."
            duration="~8 segundos"
          >
            <MiniGameBadges />
          </GameCard>

          <GameCard
            align="right"
            icon={<CrownIcon size={22} weight="light" aria-hidden="true" />}
            title="Ajedrez"
            description="Estrategia pura contra otro jugador. El que gane, cobra."
            duration="Próximamente"
            comingSoon
          />

          <GameCard
            align="left"
            icon={<GameControllerIcon size={22} weight="light" aria-hidden="true" />}
            title="Pong"
            description="Reflejos contra reflejos en tiempo real. El primero en llegar a 5, gana. Si se agota el tiempo, muerte súbita con pelota acelerada. Si tres minutos no deciden, la VRF decide al ganador."
            duration="Próximamente"
            comingSoon
          />
        </ScrollReveal>
      </div>
    </section>
  );
}
