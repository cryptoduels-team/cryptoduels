import Link from 'next/link';
import { LanguageSwitcher } from '@/shared/ui/LanguageSwitcher';
import { ThemeToggle } from '@/shared/ui/ThemeToggle';

export function Footer() {
  return (
    <footer className="border-t border-background-surface py-0">
      <div className="mx-auto flex max-w-[1400px] flex-col items-start justify-between gap-6 px-20 py-8 md:flex-row md:items-center">
        {/* Left */}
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

        {/* Right — links */}
        <nav aria-label="Pie de página">
          <ul className="flex items-center gap-8">
            <li>
              <Link
                href="/games"
                className="text-[13px] text-text-dimmed transition-colors duration-150 hover:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                style={{ transitionTimingFunction: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)' }}
              >
                Juegos
              </Link>
            </li>
            <li>
              <Link
                href="/privacy"
                className="text-[13px] text-text-dimmed transition-colors duration-150 hover:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                style={{ transitionTimingFunction: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)' }}
              >
                Privacidad
              </Link>
            </li>
            <li>
              <Link
                href="/terms"
                className="text-[13px] text-text-dimmed transition-colors duration-150 hover:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                Términos
              </Link>
            </li>
            <li>
              <Link
                href="/accesibilidad"
                className="text-[13px] text-text-dimmed transition-colors duration-150 hover:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                Accesibilidad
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
    </footer>
  );
}
