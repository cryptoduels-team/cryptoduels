'use client';

import { catchError, type ErrorInfo } from 'next/error';
import { Button } from '@/shared/ui/button';

interface ErrorBoundaryOwnProps {
  title?: string;
}

function ErrorFallback({ title }: ErrorBoundaryOwnProps, { retry }: ErrorInfo) {
  return (
    <div
      role="alert"
      className="flex min-h-[40dvh] flex-col items-center justify-center gap-4 px-4"
    >
      <p className="font-display text-lg font-semibold text-foreground">
        {title ?? 'Algo salió mal'}
      </p>
      <Button type="button" size="sm" onClick={retry}>
        Reintentar
      </Button>
    </div>
  );
}

export default catchError(ErrorFallback);
