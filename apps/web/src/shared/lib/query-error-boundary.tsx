'use client';

import { unstable_catchError, type ErrorInfo } from 'next/error';
import { QueryErrorResetBoundary } from '@tanstack/react-query';
import type { ReactNode } from 'react';

interface QueryErrorFallbackProps {
  title?: string;
}

function QueryErrorFallback(
  props: QueryErrorFallbackProps,
  { unstable_retry: retry }: ErrorInfo,
): ReactNode {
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

export const QueryBoundary = unstable_catchError(QueryErrorFallback);

export { QueryErrorFallback };
