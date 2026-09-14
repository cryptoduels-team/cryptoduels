import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Declaración de accesibilidad',
  description: 'Compromiso de CryptoDuels con la accesibilidad web siguiendo WCAG 2.2.',
  robots: { index: true, follow: true },
};

export default function AccessibilityPage() {
  return (
    <main className="min-h-[100dvh] bg-background text-foreground">
      <div className="mx-auto max-w-7xl px-6 py-16">
        <h1 className="mb-8 font-display text-3xl font-bold text-text-primary">
          Declaración de accesibilidad
        </h1>
        <div className="space-y-6 text-text-secondary">
          <p className="text-pretty">
            CryptoDuels está comprometido con la accesibilidad web. Nos esforzamos por cumplir las
            directrices WCAG 2.2 nivel AA en todas nuestras páginas.
          </p>
          <h2 className="font-display text-xl font-semibold text-text-primary">
            Medidas implementadas
          </h2>
          <ul className="list-disc space-y-2 pl-6">
            <li>Navegación por teclado en todas las interfaces de juego.</li>
            <li>Atributos ARIA en componentes interactivos (combobox, diálogos, alertas).</li>
            <li>Contraste de color mínimo 3:1 para elementos no textuales.</li>
            <li>Soporte para prefers-reduced-motion y prefers-reduced-transparency.</li>
            <li>Enlace de saltar al contenido principal en todas las páginas.</li>
          </ul>
          <h2 className="font-display text-xl font-semibold text-text-primary">Contacto</h2>
          <p className="text-pretty">
            Si encuentras una barrera de accesibilidad, contáctanos en
            <a
              href="https://github.com/cryptoduels"
              target="_blank"
              rel="noopener noreferrer"
              // WCAG 1.4.1 (link-in-text-block): an inline link in a text block
              // must not be distinguishable by colour alone. axe flags
              // text-accent-on-body-text — the underline is the distinguisher.
              className="text-accent underline underline-offset-2 hover:text-accent-hover"
            >
              {' '}
              nuestro GitHub{' '}
            </a>
            abriendo un issue con la etiqueta &quot;accessibility&quot;.
          </p>
        </div>
      </div>
    </main>
  );
}
