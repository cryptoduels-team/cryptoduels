'use client';

import { m } from 'framer-motion';

export function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div
      role="alert"
      aria-live="assertive"
      className="flex min-h-[60dvh] flex-col items-center justify-center gap-4 px-4"
    >
      <h2 className="font-display text-xl font-semibold text-foreground">Algo salió mal</h2>
      <p className="text-center text-sm text-text-muted">
        Se produjo un error inesperado{error.digest ? ` (ref: ${error.digest})` : ''}
      </p>
      <m.button
        type="button"
        onClick={reset}
        whileHover={{ scale: 1.03 }}
        whileTap={{ scale: 0.96 }}
        transition={{ type: 'spring', stiffness: 400, damping: 28 }}
        className="rounded-full bg-accent px-6 py-2 text-sm font-medium text-accent-foreground hover:bg-accent-hover transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        Reintentar
      </m.button>
    </div>
  );
}
