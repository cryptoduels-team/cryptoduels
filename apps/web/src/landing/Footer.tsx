import Link from 'next/link';
import { LanguageSwitcher } from '@/shared/ui/LanguageSwitcher';
import { ThemeToggle } from '@/shared/ui/ThemeToggle';

const FOOTER_COLS = [
  {
    label: 'Producto',
    links: [{ label: 'Historial', href: '/history' }],
  },
  {
    label: 'Recursos',
    links: [{ label: 'Transparencia', href: '/transparency' }],
  },
  {
    label: 'Legal',
    links: [
      { label: 'Estado del sistema', href: '/status' },
      { label: 'Cookies', href: '/privacy#cookies' },
      { label: 'Accesibilidad', href: '/accessibility' },
    ],
  },
];

export function Footer() {
  return (
    <footer className="border-t border-background-surface py-0">
      <div className="mx-auto max-w-[1280px] px-6">
        {/* Top row — brand + columns + links */}
        <div className="flex flex-col gap-8 py-8 md:flex-row md:items-start md:justify-between">
          {/* Brand */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-col gap-1.5">
              <span className="font-display text-base font-bold tracking-[-0.2px] text-text-dimmed">
                CryptoDuels
              </span>
              <span className="text-xs text-text-dimmed">© 2026 CryptoDuels</span>
            </div>
            <div className="flex items-center gap-2">
              <ThemeToggle />
              <LanguageSwitcher />
            </div>
          </div>

          {/* Footer columns */}
          <nav
            aria-label="Navegación del pie de página"
            className="flex flex-wrap gap-x-12 gap-y-4"
          >
            {FOOTER_COLS.map((col) => (
              <div key={col.label} className="flex flex-col gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-text-dimmed">
                  {col.label}
                </span>
                <ul className="flex flex-col gap-1.5">
                  {col.links.map((link) => (
                    <li key={link.label}>
                      <Link
                        href={link.href}
                        className="text-[13px] text-text-dimmed transition-colors duration-150 hover:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        style={{ transitionTimingFunction: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)' }}
                      >
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>

          {/* Social / external links */}
          <nav aria-label="Enlaces externos">
            <ul className="flex items-center gap-6">
              <li>
                <Link
                  href="/lobby"
                  className="text-[13px] text-text-dimmed transition-colors duration-150 hover:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  style={{ transitionTimingFunction: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)' }}
                >
                  Juegos
                </Link>
              </li>
              <li>
                <a
                  href="https://github.com/cryptoduels"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[13px] text-text-dimmed transition-colors duration-150 hover:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  style={{ transitionTimingFunction: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)' }}
                >
                  GitHub
                </a>
              </li>
              <li>
                <a
                  href="https://x.com/cryptoduels"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[13px] text-text-dimmed transition-colors duration-150 hover:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  style={{ transitionTimingFunction: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)' }}
                >
                  Twitter / X
                </a>
              </li>
            </ul>
          </nav>
        </div>

        {/* Bottom row — copyright + social */}
        <div className="flex flex-col items-center justify-between gap-3 border-t border-background-surface px-0.5 py-4 md:flex-row">
          <span className="text-[10px] leading-none text-text-dimmed">
            © 2026 CryptoDuels · Todos los derechos reservados
          </span>
          <div className="flex items-center gap-4 text-[10px] text-text-dimmed">
            <span>Hecho en Ronin</span>
            <Link href="/privacy" className="underline-offset-2 hover:underline">
              Privacidad
            </Link>
            <Link href="/terms" className="underline-offset-2 hover:underline">
              Términos
            </Link>
            <a
              href="https://discord.com/invite/cryptoduels"
              target="_blank"
              rel="noopener noreferrer"
              className="underline-offset-2 hover:underline"
            >
              Discord
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
