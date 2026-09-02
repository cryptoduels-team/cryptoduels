'use client';

import { useEffect } from 'react';
import { initTrustedTypes } from '@/shared/lib/trusted-types';

/**
 * Initializes the Trusted Types policy on mount.
 *
 * @security Trusted Types went Baseline cross-browser Feb 2026.
 * Blocks DOM-API-driven XSS (innerHTML, script.src, etc.) that bypasses
 * nonce-based CSP. The policy is created once per page load.
 *
 * @see apps/web/src/shared/lib/trusted-types.ts
 */
export function TrustedTypesProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    initTrustedTypes();
  }, []);

  return <>{children}</>;
}
