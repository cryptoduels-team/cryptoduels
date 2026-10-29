import {
  ArrowSquareOutIcon,
  LightningIcon,
  LockIcon,
  ShieldCheckIcon,
} from '@phosphor-icons/react/dist/ssr';
import Link from 'next/link';
import { HeroReceipt } from '@/landing/HeroReceipt';
import { HeroTicket } from '@/landing/HeroTicket';
import { ScrollToButton } from '@/landing/ScrollToButton';

/**
 * Eyebrow — frame 13. Square monospace badge per design:
 * "■ DUELOS P2P · RONIN · USDC"
 */
function HeroEyebrow() {
  return (
    <span className="hero-eyebrow inline-flex cursor-pointer items-center gap-1.5 self-start rounded-md border border-border px-2.5 py-1 font-mono text-[11px] font-medium tracking-[0.12em] text-foreground transition-colors hover:border-border-bright">
      <span aria-hidden="true">■</span>DUELOS P2P · RONIN · USDC
      <ArrowSquareOutIcon
        size={10}
        weight="thin"
        className="text-text-dimmed transition-opacity group-hover:opacity-70"
        aria-hidden="true"
      />
    </span>
  );
}

export function HeroSection() {
  return (
    <section className="relative overflow-hidden pt-28 pb-36" aria-labelledby="hero-heading">
      {/* Background glows */}
      <div
        className="pointer-events-none absolute right-[10%] top-[-100px] size-[800px] rounded-full"
        style={{
          background: 'radial-gradient(circle, var(--accent-glow-medium) 0%, transparent 70%)',
        }}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute left-[-150px] top-[200px] size-[500px] rounded-full"
        style={{
          background: 'radial-gradient(circle, var(--accent-glow-soft) 0%, transparent 70%)',
        }}
        aria-hidden="true"
      />

      <div className="mx-auto max-w-[1280px] px-6">
        <div className="grid grid-cols-1 gap-16 md:grid-cols-[55fr_45fr] md:items-center">
          {/* Left column */}
          <div className="flex flex-col gap-9">
            <HeroEyebrow />

            <div className="hero-headline flex flex-col gap-0.5">
              <h1
                id="hero-heading"
                className="font-display text-[clamp(2.5rem,5.5vw,4.25rem)] font-semibold leading-none tracking-[-0.03em] text-foreground"
              >
                Dos jugadores.
                <br />
                Un bote.
                <br />
                <span className="font-bold text-accent">Nada que confiar.</span>
              </h1>
            </div>

            <p className="hero-subheadline max-w-[520px] text-lg leading-relaxed text-text-secondary">
              Duelos 1 contra 1 con USDC real. El ganador se lleva el bote; el resultado lo firma
              Ronin VRF y lo puedes comprobar tú. Sin casa, sin custodia, sin letra pequeña.
            </p>

            {/* CTA row */}
            <div className="hero-ctas flex flex-wrap items-center gap-4">
              <Link
                href="/lobby"
                transitionTypes={['slide-in']}
                className="press-feedback group inline-flex h-11 w-fit items-center gap-2 rounded-md bg-accent px-6 font-display text-lg font-semibold text-background transition-colors duration-200 hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                style={{ transitionTimingFunction: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)' }}
              >
                Entrar a la arena
                <span
                  className="flex size-6 items-center justify-center rounded bg-accent-hover/80 transition-transform duration-200 group-hover:translate-x-0.5"
                  aria-hidden="true"
                >
                  <svg width="12" height="12" viewBox="0 0 18 18" fill="none" aria-hidden="true">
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

              <ScrollToButton
                targetId="how-it-works"
                className="press-feedback inline-flex h-11 w-fit items-center gap-2 rounded-md border border-border-bright px-6 font-display text-lg font-medium text-foreground transition-colors duration-200 hover:border-border-bright hover:bg-background-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                style={{ transitionTimingFunction: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)' }}
              >
                Ver cómo funciona
                <span className="text-text-dimmed" aria-hidden="true">
                  ▷
                </span>
              </ScrollToButton>
            </div>

            {/* Trust badges — order matches design: custodia → VRF → retiro */}
            <div className="hero-trust flex flex-wrap items-center gap-5">
              <span className="flex items-center gap-1.5 text-xs text-text-muted">
                <LockIcon
                  size={14}
                  weight="light"
                  className="text-text-dimmed"
                  aria-hidden="true"
                />
                Sin custodia
              </span>
              <span className="text-xs text-text-dimmed" aria-hidden="true">
                ·
              </span>
              <span className="flex items-center gap-1.5 text-xs text-text-muted">
                <ShieldCheckIcon
                  size={14}
                  weight="light"
                  className="text-text-dimmed"
                  aria-hidden="true"
                />
                VRF verificable
              </span>
              <span className="text-xs text-text-dimmed" aria-hidden="true">
                ·
              </span>
              <span className="flex items-center gap-1.5 text-xs text-text-muted">
                <LightningIcon
                  size={14}
                  weight="light"
                  className="text-text-dimmed"
                  aria-hidden="true"
                />
                Retiro 24/7
              </span>
            </div>
          </div>

          {/* Right visual — static product illustration (ticket + receipt) */}
          <div className="hero-visual hidden md:flex md:flex-col md:gap-3" aria-hidden="true">
            <HeroTicket />
            <HeroReceipt />
          </div>
        </div>
      </div>
    </section>
  );
}
