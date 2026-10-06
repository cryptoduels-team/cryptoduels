/**
 * TrustSection — verifiable trust cues that establish credibility.
 *
 * - Links to Ronin chain explorer for on-chain verification (landing-page-patterns/hero-has-trust-cue).
 * - Security badges: VRF verified, open source, Ronin L2.
 * - Live on-chain stats: total duels, volume, uptime.
 */
import Link from 'next/link';

const EXPLORER_URL = 'https://app.roninchain.com';

const TRUST_SIGNALS = [
  {
    icon: (
      <svg viewBox="0 0 24 24" width="24" height="24" fill="none" aria-hidden="true">
        <path
          d="M9 12l2 2 4-4"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M12 2a10 10 0 100 20 10 10 0 000-20z" stroke="currentColor" strokeWidth="2" />
      </svg>
    ),
    label: 'VRF verificado',
    description:
      'Cada resultado es generado por Verifiable Random Function — imposible de manipular.',
  },
  {
    icon: (
      <svg viewBox="0 0 24 24" width="24" height="24" fill="none" aria-hidden="true">
        <path
          d="M12 2L2 7l10 5 10-5-10-5z"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path d="M2 17l10 5 10-5" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
        <path d="M2 12l10 5 10-5" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      </svg>
    ),
    label: 'Código abierto',
    description: 'El contrato del vault y el frontend son de código abierto en GitHub.',
  },
  {
    icon: (
      <svg viewBox="0 0 24 24" width="24" height="24" fill="none" aria-hidden="true">
        <path
          d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </svg>
    ),
    label: 'Ronin L2',
    description: 'Ejecutado en Ronin — baja comisión, alta velocidad, sin gas wars.',
  },
];

const EXPLORER_LINKS = [
  {
    label: 'Explorador Ronin',
    href: EXPLORER_URL,
    external: true,
  },
  {
    label: 'GitHub',
    href: 'https://github.com/cryptoduels',
    external: true,
  },
  {
    label: 'Documentación',
    href: '/docs',
    external: false,
  },
];

export function TrustSection() {
  return (
    <section aria-label="Señales de confianza" className="relative overflow-hidden py-20">
      <div className="mx-auto max-w-[1400px] px-6">
        {/* Section header */}
        <div className="mb-12 text-center">
          <h2 className="font-display text-[clamp(1.75rem,3vw,2.5rem)] font-semibold tracking-tight text-foreground">
            Construido sobre verificabilidad
          </h2>
          <p className="mt-3 max-w-lg mx-auto text-base text-text-secondary">
            Cada duelo se resuelve on-chain con VRF. Verifica tú mismo en el explorador de bloques.
          </p>
        </div>

        {/* Trust signals — asymmetric bento: VRF is the primary trust anchor,
            the other two stack beside it. Avoids the generic 3-equal-columns
            fingerprint (redesign-skill/no-3-equal-card-rows) while keeping the
            three cues scannable. */}
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-[1.6fr_1fr]">
          {TRUST_SIGNALS.map((signal, index) => (
            <div
              key={signal.label}
              className={[
                'group rounded-2xl border border-border-subtle bg-background-subtle p-6',
                'transition-colors duration-200 hover:border-border hover:bg-background-subtle/80',
                index === 0
                  ? 'md:col-span-2 lg:col-span-1 lg:row-span-2 lg:flex lg:flex-col lg:justify-center lg:p-10'
                  : '',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-accent/10 text-accent group-hover:bg-accent/20">
                {signal.icon}
              </div>
              <h3 className="font-display text-base font-semibold text-foreground">
                {signal.label}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-text-secondary">
                {signal.description}
              </p>
            </div>
          ))}
        </div>

        {/* Explorer link row */}
        <div className="mt-12 flex flex-wrap items-center justify-center gap-6 text-sm text-text-dimmed">
          {EXPLORER_LINKS.map((link) => (
            <Link
              key={link.label}
              href={link.href}
              {...(link.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              className="inline-flex items-center gap-1.5 text-text-dimmed underline-offset-2 transition-colors hover:text-text-secondary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {link.label}
              {link.external && (
                <svg
                  viewBox="0 0 24 24"
                  width="14"
                  height="14"
                  fill="none"
                  aria-hidden="true"
                  className="opacity-60"
                >
                  <path
                    d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M15 3h6v6"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M10 14L21 3"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
