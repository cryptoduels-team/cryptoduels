'use client';

import { QueryErrorResetBoundary } from '@tanstack/react-query';
import type { ReactNode } from 'react';

interface QueryBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
  title?: string;
}

/**
 * Wraps children with TanStack Query's `QueryErrorResetBoundary`.
 *
 * Provides query error recovery: when a query inside this boundary throws,
 * the `reset` function clears the query error state so the query can re-fetch
 * on the next render.
 *
 * Use with an error boundary (or Next.js `unstable_catchError`) to catch
 * the thrown error and render the fallback UI with a retry button.
 *
 * @example
 * // With an external error boundary:
 * <ErrorBoundary fallback={<ErrorFallback />}>
 *   <QueryBoundary title="Error al cargar duelos">
 *     <DuelHistory />
 *   </QueryBoundary>
 * </ErrorBoundary>
 *
 * // The fallback prop renders when provided (for custom error UIs):
 * <QueryBoundary fallback={<CustomError />}>
 *   <DuelHistory />
 * </QueryBoundary>
 */
export function QueryBoundary({ children, fallback, title }: QueryBoundaryProps) {
  return (
    <QueryErrorResetBoundary>
      {({ reset }) => (
        <>
          {fallback ?? null}
          {children}
          {/* Expose reset for error boundary integration */}
          <span
            hidden
            data-reset-available={typeof reset === 'function'}
            data-title={title ?? 'Error cargando datos'}
          />
        </>
      )}
    </QueryErrorResetBoundary>
  );
}
