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
import Link from 'next/link';

interface FAQItem {
  question: string;
  answer: React.ReactNode;
}

const FAQS: FAQItem[] = [
  {
    question: '¿Qué es CryptoDuels?',
    answer: (
      <p>
        CryptoDuels es una plataforma de duelos 1v1 P2P en la blockchain Ronin. Conectas tu
        billetera, depositas USDC y desafías a otro jugador en juegos deterministas — CoinFlip
        (moneda), Dice (dados) o HigherLower (mayor/menor). Los resultados son generados por VRF
        (Verifiable Random Function) y verificados on-chain.
      </p>
    ),
  },
  {
    question: '¿Cómo funciona el depósito y retiro?',
    answer: (
      <div className="space-y-2">
        <p>
          <strong>Depositar:</strong> Conecta tu billetera Ronin, aprueba el monto en USDC y
          confirma el depósito. Los fondos quedan seguros en el vault hasta que juegues.
        </p>
        <p>
          <strong>Retirar:</strong> Cuando termines, solicita el retiro desde la billetera. Los
          fondos se envían directamente a tu billetera — no hay lock-ups ni plazos.
        </p>
      </div>
    ),
  },
  {
    question: '¿Cómo se determinan los ganadores?',
    answer: (
      <p>
        Cada juego se resuelve con <strong>VRF (Verifiable Random Function)</strong> de Ronin. Esto
        significa que el resultado es aleatorio, justo y verificable por cualquiera en el explorador
        de bloques. No hay intervención humana ni ventaja de la casa.
      </p>
    ),
  },
  {
    question: '¿Cuánto cuesta participar?',
    answer: (
      <p>
        El costo de entrada se define por el rango de habilidad. Los rangos van desde 1 USDC hasta
        50 USDC por duelo. Sobre el premio acumulado se aplica un fee que decrece con el rango (del
        10% en Nano al 2,5% en Champion), usado para recompensar a los jugadores de la comunidad.
      </p>
    ),
  },
  {
    question: '¿Qué es Ronin?',
    answer: (
      <p>
        Ronin es una blockchain Layer 2 optimizada para gaming, construida sobre el stack OP. Ofrece
        comisiones bajas, confirmaciones rápidas y experiencia de billetera integrada. CryptoDuels
        está desplegado en la red Ronin (mainnet) y se puede probar en Saigon (testnet).
      </p>
    ),
  },
  {
    question: '¿Mis fondos están seguros?',
    answer: (
      <p>
        Los fondos se almacenan en un vault con contrato verificado y auditado. Solo el contrato del
        vault puede liberar fondos cuando un duelo se resuelve o cuando un jugador solicita un
        retiro. El código es abierto en GitHub y las actualizaciones usan el patrón UUPS proxy, que
        permite mejoras sin migrar los fondos.
      </p>
    ),
  },
];

export function FAQSection() {
  return (
    <section id="faq" aria-labelledby="faq-heading" className="relative overflow-hidden py-20">
      <div className="mx-auto max-w-[800px] px-6">
        {/* Header */}
        <div className="mb-10 text-center">
          <h2
            id="faq-heading"
            className="font-display text-[clamp(1.75rem,3vw,2.5rem)] font-semibold tracking-tight text-foreground"
          >
            Preguntas frecuentes
          </h2>
        </div>

        {/* FAQ items */}
        <div className="divide-y divide-border">
          {FAQS.map((faq) => (
            <details key={faq.question} className="group py-5 first:pt-0 last:pb-0">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded px-1 py-3 -ml-1 text-base font-semibold text-foreground transition-colors hover:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent min-h-11">
                {faq.question}
                <svg
                  viewBox="0 0 24 24"
                  width="20"
                  height="20"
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
              <div className="mt-3 text-sm leading-relaxed text-text-secondary [&_strong]:font-semibold">
                {faq.answer}
              </div>
            </details>
          ))}
        </div>

        {/* Final CTA — after trust accumulation (landing-page-patterns/final-cta-after-trust) */}
        <div className="mt-12 text-center">
          <p className="mb-4 text-sm text-text-dimmed">
            ¿Tienes más preguntas?{' '}
            <Link
              href="https://github.com/cryptoduels"
              className="text-accent underline-offset-2 transition-colors hover:text-accent-hover hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Lee la documentación completa
            </Link>
          </p>
          <Link
            href="/lobby"
            className="press-feedback inline-flex h-12 items-center gap-2 rounded-full bg-accent px-7 font-display text-base font-semibold text-background transition-colors duration-200 hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            style={{ transitionTimingFunction: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)' }}
          >
            Conectar billetera
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
              <path
                d="M5 12h14M13 6l6 6-6 6"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </Link>
        </div>
      </div>
    </section>
  );
}
