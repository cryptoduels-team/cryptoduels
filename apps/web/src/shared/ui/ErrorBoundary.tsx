'use client';

import { unstable_catchError, type ErrorInfo } from 'next/error';

interface ErrorBoundaryOwnProps {
  title?: string;
}

function ErrorFallback(
  { title }: ErrorBoundaryOwnProps,
  { unstable_retry: retry }: ErrorInfo,
) {
  return (
    <div
      role="alert"
      className="flex min-h-[40dvh] flex-col items-center justify-center gap-4 px-4"
    >
      <p className="font-display text-lg font-semibold text-foreground">
        {title ?? 'Algo salió mal'}
      </p>
      <button
        type="button"
        onClick={retry}
        className="rounded-full bg-accent px-6 py-2 text-sm font-medium text-accent-foreground hover:bg-accent-hover transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        Reintentar
      </button>
    </div>
  );
}

export default unstable_catchError(ErrorFallback);
