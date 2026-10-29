/**
 * FAQSection — Frequently Asked Questions for the landing page.
 *
 * Covers: deposit, withdrawal, fees, game fairness, security, Ronin chain.
 * Uses native <details>/<summary> for accessibility (no JS dependency).
 *
 * Closes NOT_IMPL gaps:
 * - landing-page-patterns/final-cta-after-trust (CTA appears after FAQ section)
 * - landing-page-patterns/live-activity-feed (Trust section before FAQ builds trust)
 */
import { ArrowSquareOutIcon } from '@phosphor-icons/react/dist/ssr';
import Link from 'next/link';

interface FAQItem {
  question: string;
  answer: React.ReactNode;
}

const FAQS: FAQItem[] = [
  {
    question: '¿La plataforma puede quedarse con mi dinero?',
    answer: (
      <p>
        No. El USDC vive en el contrato; el backend solo ejecuta. Puedes retirar con la función
        withdraw aunque nuestros servidores estén caídos.
      </p>
    ),
  },
  {
    question: '¿Cómo sé que el resultado no está manipulado?',
    answer: (
      <p>
        La semilla es generada por Ronin VRF y firmada on-chain. Puedes verificar el resultado en el
        explorador de bloques sin confiar en nosotros. Cada bote se bloquea antes de empezar.
      </p>
    ),
  },
  {
    question: '¿Qué pasa si mi rival se desconecta?',
    answer: (
      <p>
        El duelo permanece activo en el contrato. Si tu rival se desconecta, el sistema aplica la
        regla del juego —timeout, desistencia o resolución automática según el tipo de duelo.
      </p>
    ),
  },
  {
    question: '¿Cuánto tarda un duelo?',
    answer: (
      <p>
        Los juegos instantáneos (cara o cruz, dados, mayor/menor, piedra papel tijera) se resuelven
        en 8-9 segundos. El ajedrez dura entre 5 y 15 minutos. Pong, próximamente, será de ~2
        minutos.
      </p>
    ),
  },
  {
    question: '¿Necesito RON para jugar?',
    answer: (
      <p>
        No. Ronin es una capa 2 con gas subsidiado. Solo necesitas USDC para competir; no se
        requiere RON para depositar, apostar ni retirar.
      </p>
    ),
  },
  {
    question: '¿Qué billetera puedo usar?',
    answer: (
      <p>
        Conecta tu billetera en un clic con Ronin Wallet, MetaMask o cualquier billetera compatible
        con la red Ronin. Para una experiencia más sencilla, Waypoint (Ronin Stash) permite
        registrarte con email o redes sociales sin instalar nada.
      </p>
    ),
  },
];

export function FAQSection() {
  return (
    <section id="faq" aria-labelledby="faq-heading" className="relative overflow-hidden py-20">
      <div className="mx-auto max-w-[1280px] px-6">
        {/* Header — left column */}
        <div className="mb-10 flex flex-col gap-3.5">
          <h2
            id="faq-heading"
            className="font-display text-[clamp(1.5rem,3vw,2.375rem)] font-bold leading-tight tracking-tight text-foreground"
          >
            Lo que preguntarías antes de poner dinero.
          </h2>
          <p className="max-w-[520px] text-sm leading-relaxed text-text-secondary">
            Si falta algo, escríbenos: las respuestas también están en la documentación pública.
          </p>
          <Link
            href="https://github.com/cryptoduels"
            className="flex w-fit items-center gap-1.5 text-sm font-medium text-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            Ir a soporte
            <ArrowSquareOutIcon size={12} weight="thin" aria-hidden="true" />
          </Link>
        </div>

        {/* FAQ items */}
        <div className="flex flex-col divide-y divide-border">
          {FAQS.map((faq) => (
            <details key={faq.question} className="group py-4 first:pt-0 last:pb-0">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded px-1 py-2 -ml-1 text-sm font-semibold text-foreground transition-colors hover:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent min-h-10">
                <span className="pr-4">{faq.question}</span>
                <svg
                  viewBox="0 0 24 24"
                  width={18}
                  height={18}
                  fill="none"
                  aria-hidden="true"
                  className="shrink-0 opacity-50 transition-transform duration-200 group-open:rotate-180"
                >
                  <path
                    d="M6 9l6 6 6-6"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </summary>
              <div className="mt-2 pb-3 text-sm leading-relaxed text-text-secondary">
                {faq.answer}
              </div>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
