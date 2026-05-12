'use client';

import * as Sentry from '@sentry/nextjs';
/**
 * global-error.tsx — Catches errors in the root layout itself.
 *
 * This boundary is the LAST resort: it replaces the entire <html>/<body>
 * when an unhandled error propagates past the root layout.
 * Kept minimal — no design tokens, no external deps.
 *
 * Brand hex literals are imported from `app/_constants/branding.ts` because
 * CSS custom properties from `app/tokens/base.css` may not be available when
 * this boundary fires (the bundle that defines them might be the thing that
 * crashed).
 */
import { useEffect } from 'react';
import {
  BRAND_ACCENT_ALT,
  BRAND_DARK,
  BRAND_FG_DIMMED,
  BRAND_FG_MUTED,
  BRAND_FG_PRIMARY,
  BRAND_WHITE,
} from './_constants/branding';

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
          background: BRAND_DARK,
          color: BRAND_FG_PRIMARY,
        }}
      >
        <h1 style={{ fontSize: '1.5rem', fontWeight: 600 }}>Algo salió mal</h1>
        <p style={{ color: BRAND_FG_MUTED, marginTop: '0.5rem' }}>
          Se produjo un error inesperado. Si persiste, contacta al equipo.
        </p>
        {error.digest && (
          <p
            style={{
              color: BRAND_FG_DIMMED,
              fontSize: '12px',
              marginTop: '1rem',
              fontFamily: 'monospace',
            }}
          >
            Ref: {error.digest}
          </p>
        )}
        {/*
         * Retry button styles are inline because this boundary cannot rely on
         * the design-token pipeline being available — see file docstring.
         * Hex literals are sourced from `_constants/branding.ts` so the brand
         * colors stay in lockstep with `app/tokens/base.css`.
         */}
        {/* react-doctor-disable-next-line react-doctor/no-inline-exhaustive-style */}
        <button
          type="button"
          onClick={() => reset()}
          style={{
            marginTop: '1.5rem',
            padding: '0.5rem 1rem',
            background: BRAND_ACCENT_ALT,
            color: BRAND_WHITE,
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
