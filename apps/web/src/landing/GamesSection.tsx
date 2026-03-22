import { Coin, DiceFive, ArrowsDownUp, Timer } from '@phosphor-icons/react/dist/ssr';
import { EyebrowBadge } from '@/shared/ui/EyebrowBadge';

interface GameCardProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  duration: string;
  align: 'left' | 'right';
}

function GameCard({ icon, title, description, duration, align }: GameCardProps) {
  return (
    <div
      className={
        align === 'right'
          ? 'game-card-item ml-auto max-w-2xl opacity-0 translate-y-[60px]'
          : 'game-card-item max-w-2xl opacity-0 translate-y-[60px]'
      }
    >
      {/* Outer bezel */}
      <div className="rounded-[20px] border border-border bg-background-subtle p-1.5">
        {/* Inner bezel */}
        <div className="rounded-[14px] border border-border-subtle bg-background-subtle px-[18px] py-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
          <div className="flex items-start gap-5">
            {/* Icon wrap */}
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-accent/[0.08] text-accent">
              {icon}
            </div>

            <div className="flex flex-col gap-2.5 min-w-0">
              <h3 className="font-display text-[22px] font-semibold leading-none tracking-[-0.3px] text-foreground">
                {title}
              </h3>
              <p className="text-sm leading-relaxed text-text-muted">
                {description}
              </p>
              <div className="flex items-center gap-2">
                <Timer size={13} weight="light" className="text-text-dimmed" aria-hidden="true" />
                <span className="font-mono text-xs text-text-dimmed">{duration}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function GamesSection() {
  return (
    <section
      className="py-24"
      aria-labelledby="games-heading"
      id="juegos"
    >
      <div className="mx-auto max-w-[1400px] px-6">
        {/* Header */}
        <div className="mb-12 flex flex-col gap-3">
          <EyebrowBadge>Juegos instantáneos</EyebrowBadge>
          <h2
            id="games-heading"
            className="font-display text-[clamp(1.75rem,3.5vw,2.625rem)] font-bold tracking-[-0.025em] text-foreground"
          >
            Tres formas de competir
          </h2>
        </div>

        {/* Zig-zag cards */}
        <div className="flex flex-col gap-4">
          <GameCard
            align="left"
            icon={<Coin size={22} weight="light" aria-hidden="true" />}
            title="Coin Flip"
            description="Cara o cruz. Azar puro. Acierta y llévate el prize pool."
            duration="~8 segundos"
          />
          <GameCard
            align="right"
            icon={<DiceFive size={22} weight="light" aria-hidden="true" />}
            title="Dice Roll"
            description="Tira el dado. El mayor gana. El número más alto se lleva el prize pool."
            duration="~9 segundos"
          />
          <GameCard
            align="left"
            icon={<ArrowsDownUp size={22} weight="light" aria-hidden="true" />}
            title="Higher / Lower"
            description="Número del 1 al 100. El mayor gana y cobra el prize pool."
            duration="~8 segundos"
          />
        </div>
      </div>
    </section>
  );
}
