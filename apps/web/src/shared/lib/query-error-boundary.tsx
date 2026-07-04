'use client';

import { unstable_catchError as catchError, type ErrorInfo } from 'next/error';
import { QueryErrorResetBoundary } from '@tanstack/react-query';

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

export const QueryBoundary = catchError(QueryErrorFallback);
