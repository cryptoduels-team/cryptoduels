import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Términos de servicio',
  description: 'Términos de servicio de CryptoDuels.',
  robots: { index: true, follow: true },
};

export default function TermsPage() {
  return (
    <main className="min-h-[100dvh] bg-background text-foreground">
      <div className="mx-auto max-w-7xl px-6 py-16">
        <h1 className="mb-8 font-display text-3xl font-bold text-text-primary">
          Términos de servicio
        </h1>
        <div className="space-y-6 text-text-secondary">
          <p className="text-pretty">
            Al usar CryptoDuels, aceptas estos términos. CryptoDuels es una
            plataforma de duelos P2P en la blockchain Ronin. Los resultados se
            determinan mediante VRF (Verifiable Random Function) on-chain.
          </p>
          <h2 className="font-display text-xl font-semibold text-text-primary">
            Responsabilidad
          </h2>
          <ul className="list-disc space-y-2 pl-6">
            <li>Los resultados de los duelos son deterministas y verificables on-chain.</li>
            <li>No garantizamos disponibilidad continua del servicio.</li>
            <li>Las transacciones on-chain son irreversibles.</li>
          </ul>
          <h2 className="font-display text-xl font-semibold text-text-primary">
            Prohibiciones
          </h2>
          <ul className="list-disc space-y-2 pl-6">
            <li>No está permitido el uso de bots para manipular el matchmaking.</li>
            <li>No está permitido explotar vulnerabilidades del contrato.</li>
            <li>El fraude o colusión entre jugadores resulta en baneo permanente.</li>
          </ul>
        </div>
      </div>
    </main>
  );
}
