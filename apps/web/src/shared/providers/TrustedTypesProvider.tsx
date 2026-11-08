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
 * Zod used to be configured here as JIT-less to keep its eval probe out of the
 * strict production CSP (`script-src` without 'unsafe-eval'). Zod no longer
 * reaches the browser bundle at all: the only client-side parse it served — the
 * mock-mode guard in `@/shared/lib/env` — is now a hand-written parser pinned
 * against the schema by a differential test. If a future change pulls zod back
 * into a client module, `configureZodJitless()` has to come back with it.
 *
 * @see apps/web/src/shared/lib/trusted-types.ts
 */
export function TrustedTypesProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    initTrustedTypes();
  }, []);

  return <>{children}</>;
}
