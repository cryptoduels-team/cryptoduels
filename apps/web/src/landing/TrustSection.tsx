/**
 * TrustSection — the full transparency section (frame 15).
 *
 * Structure mirrors the design:
 *   1. Head — section eyebrow, heading, description, trust bullets, link.
 *      ProofCard sits beside the head on desktop.
 *   2. Economy — fee tiers table from the TIERS registry.
 *   3. Scale / Facts — architectural guarantees.
 *
 * All three sub-sections render as a single vertical flow for accessibility;
 * the proof card floats beside the head only on desktop via grid.
 */

import { ArrowSquareOutIcon, CheckCircleIcon } from '@phosphor-icons/react/dist/ssr';
import Link from 'next/link';
import { FactsSection } from '@/landing/FactsSection';
import { ProofCard } from '@/landing/ProofCard';
import { TiersTable } from '@/landing/TiersTable';

const TRUST_BULLETS = [
  'El bote se bloquea antes de empezar: no puede desaparecer a mitad de partida.',
  'La semilla la firma el VRF; ni nosotros ni el rival podemos elegirla.',
  'El pago lo ejecuta el contrato. Si el backend cae, tu saldo sigue ahí.',
];

/**
 * Trust / transparency section — frame 15 of the landing page.
 * Composed of head+proof, economy table, and scale facts.
 */
export function TrustSection() {
  return (
    <section
      id="transparency"
      aria-label="Transparencia"
      className="relative overflow-hidden py-16"
    >
      <div className="mx-auto max-w-[1280px] px-6">
        {/* -----------------------------------------------------------
            HEAD + PROOF CARD (frame 15, "Head")
            ----------------------------------------------------------- */}
        <div className="mb-16 grid grid-cols-1 gap-12 lg:grid-cols-[1fr_400px] lg:items-start">
          {/* Left — heading + bullets */}
          <div className="flex flex-col gap-10">
            <div className="flex flex-col gap-4">
              <span className="text-[10.5px] font-normal text-brand">03 / TRANSPARENCIA</span>
              <h2 className="font-display text-[clamp(2.5rem,4vw,3rem)] font-bold leading-tight tracking-tight text-foreground">
                No te pedimos que confíes.
              </h2>
              <p className="max-w-[520px] text-[14.5px] font-normal leading-relaxed text-text-secondary">
                Cada duelo es una transacción en Ronin. Puedes ver el bote, la semilla aleatoria, el
                ganador y el pago sin pasar por nuestra interfaz.
              </p>
            </div>

            {/* Bullets */}
            <ul className="flex flex-col gap-2.5">
              {TRUST_BULLETS.map((text) => (
                <li
                  key={text}
                  className="flex items-start gap-2.5 text-[12.5px] font-normal text-foreground"
                >
                  <span className="mt-[2px] shrink-0 text-brand">
                    <CheckCircleIcon size={13} weight="fill" aria-hidden="true" />
                  </span>
                  {text}
                </li>
              ))}
            </ul>

            {/* Frame 14 actor-facing guarantee */}
            <div className="pt-2">
              <p className="font-display text-[18px] font-semibold text-foreground">
                Lo que ve el jugador, no lo que prometemos.
              </p>
              <Link
                href="https://github.com/cryptoduels/contracts"
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 flex w-fit items-center gap-2 text-[12.5px] font-medium text-foreground underline-offset-2 transition-colors hover:underline"
              >
                Leer el contrato verificado
                <ArrowSquareOutIcon size={12} weight="thin" aria-hidden="true" />
              </Link>
            </div>
          </div>

          {/* Right — ProofCard */}
          <div className="lg:sticky lg:top-6">
            <ProofCard />
          </div>
        </div>

        {/* -----------------------------------------------------------
            ECONOMY / TIERS TABLE (frame 15, "Economy")
            ----------------------------------------------------------- */}
        <div className="mb-16 rounded-xl border border-line bg-proof-panel p-9">
          <div className="mb-6 flex items-end justify-between">
            <div className="flex flex-col gap-2">
              <span className="text-[10px] font-normal text-brand">04 / ECONOMÍA</span>
              <h3 className="font-display text-[30px] font-bold leading-tight tracking-tight text-foreground">
                Cuotas claras, premios exactos.
              </h3>
            </div>
            <p className="max-w-sm text-[11.5px] font-normal text-text-secondary">
              La comisión se calcula sobre el bote, nunca sobre tu depósito.
            </p>
          </div>

          <TiersTable />
        </div>

        {/* -----------------------------------------------------------
            SCALE / FACTS (frame 15, "Scale")
            ----------------------------------------------------------- */}
        <FactsSection />
      </div>
    </section>
  );
}
