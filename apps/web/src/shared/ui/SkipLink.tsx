/**
 * SkipLink — WCAG 2.2 skip navigation (2.4.1 Bypass Blocks).
 * Hidden by default, visible on focus for keyboard users.
 * Links to #main-content in AppShell.
 */
export function SkipLink() {
  return (
    <a
      href="#main-content"
      className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground focus:outline-none focus:ring-2 focus:ring-ring"
    >
      Saltar al contenido
    </a>
  );
}
