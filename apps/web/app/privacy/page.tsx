import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Política de privacidad',
  description: 'Política de privacidad de CryptoDuels.',
  robots: { index: true, follow: true },
};

export default function PrivacyPage() {
  return (
    <main className="min-h-[100dvh] bg-background text-foreground">
      <div className="mx-auto max-w-7xl px-6 py-16">
        <h1 className="mb-8 font-display text-3xl font-bold text-text-primary">
          Política de privacidad
        </h1>
        <div className="space-y-6 text-text-secondary">
          <p className="text-pretty">
            CryptoDuels recopila el mínimo de datos necesario para proporcionar duelos P2P en la
            blockchain Ronin. No vendemos ni compartimos tus datos con terceros.
          </p>
          <h2 className="font-display text-xl font-semibold text-text-primary">
            Datos que procesamos
          </h2>
          <ul className="list-disc space-y-2 pl-6">
            <li>Dirección de wallet (para autenticación SIWE y verificación on-chain).</li>
            <li>
              Historial de duelos y transacciones (almacenado on-chain, no en nuestros servidores).
            </li>
            <li>Preferencias de idioma y tema (almacenadas en tu navegador).</li>
            <li>
              Eventos de uso agregados (tipo de duelo, resultado, importe) sin identificadores
              personales, para medir conversión y detectar discrepancias entre el servidor y la
              cadena; los procesa Vercel como encargado del tratamiento.{' '}
              <strong>No usamos cookies.</strong>
            </li>
          </ul>
          <h2 className="font-display text-xl font-semibold text-text-primary">Tus derechos</h2>
          <p className="text-pretty">
            Puedes solicitar la eliminación de tus datos en cualquier momento. Los datos on-chain
            (transacciones, resultados de duelos) son inmutables y no pueden eliminarse.
          </p>
        </div>
      </div>
    </main>
  );
}
