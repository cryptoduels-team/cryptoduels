import Link from 'next/link';

export function CTASection() {
  return (
    <section className="content-deferred relative overflow-hidden py-32" aria-labelledby="cta-heading">
      {/* Background glow */}
      <div
        className="pointer-events-none absolute left-1/2 top-[-100px] h-[700px] w-[700px] -translate-x-1/2 rounded-full"
        style={{
          background: 'radial-gradient(circle, var(--accent-glow-strong) 0%, transparent 70%)',
        }}
        aria-hidden="true"
      />

      <div className="relative mx-auto max-w-[1400px] px-6">
        <div className="flex flex-col items-center gap-7 text-center">
          <h2
            id="cta-heading"
            className="font-display text-[clamp(2rem,4.5vw,3.5rem)] font-bold leading-tight tracking-[-0.04em] text-foreground"
          >
            ¿Listo para competir?
          </h2>

          <p className="max-w-md text-lg text-text-muted">
            Conecta tu wallet y juega en menos de 60 segundos.
          </p>

          <Link
            href="/lobby"
            className="press-feedback inline-flex h-[60px] items-center justify-center rounded-full bg-accent px-10 font-display text-xl font-semibold text-white transition-colors duration-200 hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            style={{ transitionTimingFunction: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)' }}
          >
            Conectar billetera
          </Link>

          <p className="text-sm text-text-dimmed">
            Construido en Ronin · VRF Verificado · Código abierto
          </p>
        </div>
      </div>
    </section>
  );
}
