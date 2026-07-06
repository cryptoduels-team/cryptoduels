'use client';

import { unstable_catchError as catchError, type ErrorInfo } from 'next/error';
import { QueryErrorResetBoundary } from '@tanstack/react-query';

export interface ErrorFallbackConfig {
  title?: string;
  retryLabel?: string;
  onError?: (error: unknown) => void;
}

export type ErrorFallbackRenderer = (
  props: Record<string, never>,
  errorInfo: ErrorInfo,
) => React.ReactNode;

export function QueryErrorFallback(
  props: { title?: string },
  { unstable_retry: retry }: ErrorInfo,
) {
  return (
    <QueryErrorResetBoundary>
      {({ reset }) => (
        <div role="alert">
          <p>{props.title ?? 'Error cargando datos'}</p>
          <button
            type="button"
            onClick={() => {
              reset();
              retry();
            }}
          >
            Reintentar
          </button>
        </div>
      )}
    </QueryErrorResetBoundary>
  );
}

export function createErrorFallback(
  config: ErrorFallbackConfig,
): ErrorFallbackRenderer {
  const { title, retryLabel = 'Reintentar', onError } = config;

  return function ErrorFallback(
    _props: Record<string, never>,
    { unstable_retry: retry }: ErrorInfo,
  ) {
    if (onError) {
      onError(undefined);
    }

    return (
      <QueryErrorResetBoundary>
        {({ reset }) => (
          <div role="alert">
            <p>{title ?? 'Error cargando datos'}</p>
            <button
              type="button"
              onClick={() => {
                reset();
                retry();
              }}
            >
              {retryLabel}
            </button>
          </div>
        )}
      </QueryErrorResetBoundary>
    );
  };
}

export const QueryBoundary = catchError(QueryErrorFallback);
