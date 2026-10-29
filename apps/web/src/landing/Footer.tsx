import Link from 'next/link';
import { LanguageSwitcher } from '@/shared/ui/LanguageSwitcher';
import { ThemeToggle } from '@/shared/ui/ThemeToggle';

const FOOTER_PRODUCT = [
  { label: 'Arena', href: '/lobby' },
  { label: 'Juegos', href: '#juegos' },
  { label: 'Historial', href: '/history' },
  { label: 'Billetera', href: '/wallet' },
];

const FOOTER_RESOURCES = [
  { label: 'Transparencia', href: '#transparency' },
  { label: 'Contrato', href: 'https://github.com/cryptoduels/contracts', target: '_blank' },
  // No status page exists yet; the health endpoint is the real system status.
  { label: 'Estado del sistema', href: '/api/healthcheck', target: '_blank' },
  { label: 'Documentación', href: 'https://docs.cryptoduels.com' },
];

const FOOTER_LEGAL = [
  { label: 'Términos', href: '/terms' },
  { label: 'Privacidad', href: '/privacy' },
  { label: 'Cookies', href: '/privacy#cookies' },
  { label: 'Accesibilidad', href: '/accesibilidad' },
];

function FooterCol({
  label,
  links,
}: {
  label: string;
  links: { label: string; href: string; target?: string }[];
}) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-text-dimmed">
        {label}
      </span>
      <ul className="flex flex-col gap-1.5">
        {links.map((link) => (
          <li key={link.label}>
            <Link
              href={link.href}
              target={link.target}
              rel={link.target === '_blank' ? 'noopener noreferrer' : undefined}
              className="text-[13px] text-text-dimmed transition-colors duration-150 hover:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              style={{ transitionTimingFunction: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)' }}
            >
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Footer() {
  return (
    <footer className="border-t border-border py-12">
      <div className="mx-auto max-w-[1280px] px-6">
        {/* Top row — brand + columns + social */}
        <div className="flex flex-col gap-8 pb-8 md:flex-row md:items-start md:justify-between">
          {/* Brand */}
          <div className="flex flex-col gap-1.5 md:w-[200px]">
            <span className="font-display text-base font-bold tracking-[-0.2px] text-text-dimmed">
              CRYPTODUELS
            </span>
            <p className="text-xs leading-relaxed text-text-dimmed">
              Duelos P2P con resultado verificable.
            </p>
            <div className="mt-1 flex items-center gap-2">
              <ThemeToggle />
              <LanguageSwitcher />
            </div>
          </div>

          {/* Three columns */}
          <nav
            aria-label="Navegación del pie de página"
            className="flex flex-wrap gap-x-12 gap-y-4"
          >
            <FooterCol label="Producto" links={FOOTER_PRODUCT} />
            <FooterCol label="Recursos" links={FOOTER_RESOURCES} />
            <FooterCol label="Legal" links={FOOTER_LEGAL} />
          </nav>
        </div>

        {/* Bottom row — copyright + Ronin + language */}
        <div className="flex flex-col items-center justify-between gap-3 pt-6 border-t border-border md:flex-row">
          <span className="text-[10px] leading-none text-text-dimmed">
            © 2026 · Todos los derechos reservados
          </span>
          <div className="flex items-center gap-4 text-[10px] text-text-dimmed">
            <span>Hecho en Ronin</span>
            <span className="text-text-dimmed">·</span>
            <span className="uppercase">ES</span>
            <a
              href="https://discord.com/invite/cryptoduels"
              target="_blank"
              rel="noopener noreferrer"
              className="underline-offset-2 hover:underline"
            >
              Discord
            </a>
            <Link
              href="https://x.com/cryptoduels"
              target="_blank"
              rel="noopener noreferrer"
              className="underline-offset-2 hover:underline"
            >
              X
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
