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

/** Handler shape submitted to window.trustedTypes.createPolicy('default', ...). */
interface PolicyHandlers {
  createHTML: (input: string) => string;
  createScriptURL: (url: string) => string;
}

/** Capture the policy object passed to window.trustedTypes.createPolicy. */
let capturedPolicy: PolicyHandlers | null = null;

function ensureTrustedTypesMock() {
  // jsdom lacks the real Trusted Types API. Install a minimal stand-in that
  // records the policy handlers submitted to createPolicy.
  if (!window.trustedTypes) {
    Object.defineProperty(window, 'trustedTypes', {
      configurable: true,
      writable: true,
      value: {
        createPolicy: () => undefined,
        defaultPolicy: null as TrustedTypePolicy | null,
      },
    });
  }
}

beforeEach(() => {
  capturedPolicy = null;
  ensureTrustedTypesMock();
  const factory = window.trustedTypes as unknown as {
    createPolicy: (name: string, policy: PolicyHandlers) => unknown;
    defaultPolicy: TrustedTypePolicy | null;
  };
  factory.defaultPolicy = null;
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

  it('TT-4 — createHTML fails closed: does not return untrusted input', () => {
    // S5: the policy must never return untrusted input unchanged. If nothing in
    // the app uses createHTML (the app relies on React virtual-DOM rendering),
    // an empty string is the correct fail-closed value.
    initTrustedTypes();
    const apply = capturedPolicy?.createHTML as (input: string) => string;
    expect(typeof apply).toBe('function');
    const html = '<script>alert(1)</script>';
    expect(apply(html)).not.toBe(html);
  });

  it('TT-5 — does not re-create the default policy when one already exists', () => {
    // React StrictMode double-mounts effects in dev, and the CSP directive
    // lists allowed policy names WITHOUT 'allow-duplicates' — a second
    // createPolicy('default', ...) is blocked and logs a console error.
    // The initializer must treat an existing default policy as done.
    const factory = window.trustedTypes as unknown as {
      createPolicy: (name: string, policy: PolicyHandlers) => unknown;
      defaultPolicy: TrustedTypePolicy | null;
    };
    factory.defaultPolicy = { name: 'default' } as unknown as TrustedTypePolicy;

    initTrustedTypes();

    expect(vi.mocked(factory.createPolicy)).not.toHaveBeenCalled();
  });

  it('TT-6 — still creates the policy when no default policy exists yet', () => {
    initTrustedTypes();
    expect(capturedPolicy).not.toBeNull();
  });
});
