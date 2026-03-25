import Link from 'next/link';
import { ShieldCheck, Lock, Lightning } from '@phosphor-icons/react/dist/ssr';
import { EyebrowBadge } from '@/shared/ui/EyebrowBadge';

export function HeroSection() {
  return (
    <section className="relative overflow-hidden pt-28 pb-36" aria-labelledby="hero-heading">
      {/* Background glows */}
      <div
        className="pointer-events-none absolute right-[10%] top-[-100px] h-[800px] w-[800px] rounded-full"
        style={{
          background: 'radial-gradient(circle, var(--accent-glow-medium) 0%, transparent 70%)',
        }}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute left-[-150px] top-[200px] h-[500px] w-[500px] rounded-full"
        style={{
          background: 'radial-gradient(circle, var(--accent-glow-soft) 0%, transparent 70%)',
        }}
        aria-hidden="true"
      />

      <div className="mx-auto max-w-[1400px] px-6">
        <div className="grid grid-cols-1 gap-16 md:grid-cols-[55fr_45fr] md:items-center">
          {/* Left column */}
          <div className="flex flex-col gap-9">
            <EyebrowBadge className="hero-eyebrow self-start">En vivo en Ronin</EyebrowBadge>

            <div className="hero-headline flex flex-col gap-0.5">
              <h1
                id="hero-heading"
                className="font-display text-[clamp(2.5rem,5.5vw,4.25rem)] font-bold leading-none tracking-[-0.03em] text-foreground"
              >
                Duelos por USDC.
              </h1>
              <span className="font-display text-[clamp(2.5rem,5.5vw,4.25rem)] font-bold leading-none tracking-[-0.03em] text-accent">
                Gana al instante.
              </span>
            </div>

            <p className="hero-subheadline max-w-[520px] text-lg leading-relaxed text-text-secondary">
              Duelos P2P con resultados verificados por VRF. Sin ventaja de la casa. Conecta,
              deposita y reta a oponentes en segundos.
            </p>

            {/* CTA row */}
            <div className="hero-ctas flex flex-wrap items-center gap-4">
              <Link
                href="/lobby"
                className="press-feedback group inline-flex h-14 items-center gap-3 rounded-full bg-accent px-7 font-display text-lg font-semibold text-white transition-colors duration-200 hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                style={{ transitionTimingFunction: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)' }}
              >
                Empezar a jugar
                <span
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-accent-hover/80 transition-transform duration-200 group-hover:translate-x-0.5"
                  aria-hidden="true"
                >
                  <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                    <path
                      d="M3.75 9h10.5M9.75 4.5L14.25 9l-4.5 4.5"
                      stroke="white"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
              </Link>

              <button
                type="button"
                className="press-feedback inline-flex h-14 items-center rounded-full border border-border-bright px-7 font-display text-lg font-medium text-foreground transition-colors duration-200 hover:border-border-bright hover:bg-background-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                onClick={() => {
                  const target = document.getElementById('how-it-works');
                  if (!target) return;
                  const start = window.scrollY;
                  const end = target.getBoundingClientRect().top + window.scrollY;
                  const distance = end - start;
                  const startTime = performance.now();
                  const duration = 600;
                  const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
                  const step = (now: number) => {
                    const progress = Math.min((now - startTime) / duration, 1);
                    window.scrollTo(0, start + distance * ease(progress));
                    if (progress < 1) requestAnimationFrame(step);
                  };
                  requestAnimationFrame(step);
                }}
              >
                Cómo funciona
              </button>
            </div>

            {/* Trust badges */}
            <div className="hero-trust flex flex-wrap items-center gap-5">
              <span className="flex items-center gap-1.5 text-xs text-text-muted">
                <ShieldCheck
                  size={14}
                  weight="light"
                  className="text-text-dimmed"
                  aria-hidden="true"
                />
                VRF Verificado
              </span>
              <span className="text-xs text-text-dimmed" aria-hidden="true">
                ·
              </span>
              <span className="flex items-center gap-1.5 text-xs text-text-muted">
                <Lock size={14} weight="light" className="text-text-dimmed" aria-hidden="true" />
                Aprobación exacta
              </span>
              <span className="text-xs text-text-dimmed" aria-hidden="true">
                ·
              </span>
              <span className="flex items-center gap-1.5 text-xs text-text-muted">
                <Lightning
                  size={14}
                  weight="light"
                  className="text-text-dimmed"
                  aria-hidden="true"
                />
                Liquidación instantánea
              </span>
            </div>
          </div>

          {/* Right visual — two player cards with VS and prize tag */}
          <div
            className="hero-visual hidden md:flex md:flex-col md:items-center md:justify-center md:gap-6"
            aria-hidden="true"
          >
            {/* Glow */}
            <div
              className="animate-glow-pulse pointer-events-none absolute rounded-full"
              style={{
                width: 480,
                height: 480,
                background:
                  'radial-gradient(circle, var(--accent-glow-medium) 0%, transparent 70%)',
              }}
            />

            {/* Duel card cluster — horizontal row */}
            <div className="relative flex items-center gap-4">
              {/* Player A */}
              <div className="flex w-[180px] flex-col items-center gap-3 rounded-2xl border border-border bg-background-surface px-5 py-6">
                <div className="h-14 w-14 rounded-full border-2 border-accent/30 bg-background-elevated" />
                <span className="font-mono text-[11px] text-text-muted">0x4f2a…</span>
                <span className="font-display text-[15px] font-semibold text-foreground">
                  5.00 USDC
                </span>
              </div>

              {/* VS circle */}
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-accent/40 bg-accent">
                <span className="font-display text-[13px] font-bold text-white">VS</span>
              </div>

              {/* Player B */}
              <div className="flex w-[180px] flex-col items-center gap-3 rounded-2xl border border-border bg-background-surface px-5 py-6">
                <div className="h-14 w-14 rounded-full border-2 border-border-bright bg-background-elevated" />
                <span className="font-mono text-[11px] text-text-muted">0x8b1c…</span>
                <span className="font-display text-[15px] font-semibold text-foreground">
                  5.00 USDC
                </span>
              </div>
            </div>

            {/* Prize tag — separate row below the cards */}
            <div
              className="flex w-[200px] flex-col items-center gap-1 rounded-xl border border-accent/25 bg-accent-muted/30 px-6 py-3.5"
              style={{ boxShadow: 'var(--accent-glow-shadow)' }}
            >
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-accent/50">
                Bote
              </span>
              <span
                className="font-display text-[28px] font-bold leading-none tracking-[-0.5px] text-accent"
                style={{ textShadow: 'var(--accent-glow-text)' }}
              >
                9.60 USDC
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
