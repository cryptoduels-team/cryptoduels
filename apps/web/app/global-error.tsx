'use client';

import * as Sentry from '@sentry/nextjs';
/**
 * global-error.tsx — Catches errors in the root layout itself.
 *
 * This boundary is the LAST resort: it replaces the entire <html>/<body>
 * when an unhandled error propagates past the root layout.
 * Kept minimal — no design tokens, no external deps.
 */
import { useEffect } from 'react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="es">
      <body
        style={{
          fontFamily: 'system-ui, sans-serif',
          padding: '2rem',
          background: '#0a0a0a',
          color: '#e5e5e5',
        }}
      >
        <h1 style={{ fontSize: '1.5rem', fontWeight: 600 }}>Algo salió mal</h1>
        <p style={{ color: '#a1a1aa', marginTop: '0.5rem' }}>
          Se produjo un error inesperado. Si persiste, contacta al equipo.
        </p>
        {error.digest && (
          <p
            style={{
              color: '#71717a',
              fontSize: '12px',
              marginTop: '1rem',
              fontFamily: 'monospace',
            }}
          >
            Ref: {error.digest}
          </p>
        )}
        <button
          type="button"
          onClick={() => reset()}
          style={{
            marginTop: '1.5rem',
            padding: '0.5rem 1rem',
            background: '#6d28d9',
            color: 'white',
            border: 'none',
            borderRadius: '8px',
            cursor: 'pointer',
            fontSize: '14px',
            fontWeight: 500,
            outline: 'revert',
          }}
        >
          Reintentar
        </button>
      </body>
    </html>
  );
}
