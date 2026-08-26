/**
 * Tests for Trusted Types policy initializer.
 *
 * The policy `default` MUST provide createScriptURL alongside createHTML.
 * Next.js 16 Turbopack assigns `script.src` at runtime to load lazy chunks.
 * With `require-trusted-types-for 'script'` in the production CSP (csp-config.ts)
 * and no `default` createScriptURL policy, every chunk load throws
 * "TypeError: Failed to set the 'src' property... requires 'TrustedScriptURL'"
 * and the root layout hydration fails — surfacing global-error.tsx on every route
 * (engram deploy/vercel-ci-pnpm, 2026-08-21).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initTrustedTypes } from './trusted-types';

/** Capture the policy object passed to window.trustedTypes.createPolicy. */
let capturedPolicy: Record<string, Function> | null = null;

function ensureTrustedTypesMock() {
  // jsdom lacks the real Trusted Types API. Install a minimal stand-in that
  // records the policy handlers submitted to createPolicy.
  if (!window.trustedTypes) {
    Object.defineProperty(window, 'trustedTypes', {
      configurable: true,
      writable: true,
      value: { createPolicy: () => undefined },
    });
  }
}

beforeEach(() => {
  capturedPolicy = null;
  ensureTrustedTypesMock();
  const factory = window.trustedTypes as unknown as {
    createPolicy: (name: string, policy: Record<string, Function>) => unknown;
  };
  vi.spyOn(factory, 'createPolicy').mockImplementation((_name, policy) => {
    capturedPolicy = policy;
    return policy;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  capturedPolicy = null;
});

describe('initTrustedTypes', () => {
  it('TT-1 — registers a "default" policy', () => {
    initTrustedTypes();
    expect(capturedPolicy).not.toBeNull();
  });

  it('TT-2 — policy defines createScriptURL so Next.js Turbopack can assign script.src', () => {
    // Regression: CSP `require-trusted-types-for 'script'` + policy without
    // createScriptURL throws "Failed to set the 'src' property" → global-error.tsx.
    initTrustedTypes();
    expect(typeof capturedPolicy?.createScriptURL).toBe('function');
  });

  it('TT-3 — createScriptURL returns the same-origin URL unchanged (Turbopack chunk loader)', () => {
    // Turbopack assigns only internal /_next/static/... URLs (same-origin,
    // already governed by CSP script-src 'self'). The policy must return the
    // URL untouched so the chunk loader works and arbitrary URLs stay blocked
    // by the nonce CSP.
    initTrustedTypes();
    const apply = capturedPolicy?.createScriptURL as (url: string) => string;
    expect(apply).toBeTypeOf('function');
    expect(apply('/_next/static/immutable/chunks/example.js')).toBe(
      '/_next/static/immutable/chunks/example.js',
    );
  });

  it('TT-4 — retains the createHTML pass-through (React/DOMPurify sink compatibility)', () => {
    initTrustedTypes();
    const apply = capturedPolicy?.createHTML as (input: string) => string;
    expect(typeof apply).toBe('function');
    const html = '<div>contenido</div>';
    expect(apply(html)).toBe(html);
  });
});