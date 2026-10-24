/**
 * Tests for the CSP `connect-src` builder.
 *
 * The browser wagmi publicClient (balanceOf, waitForTransactionReceipt) reads
 * the Saigon RPC over HTTPS. In Saigon E2E integration mode the connect-src
 * previously allowed only localhost, so those reads were CSP-blocked: the
 * deposit UI froze on "Confirmando aprobación…" with a "--" balance (engram
 * saigon-e2e rerun 2026-05-20). Integration must allow the same Saigon RPC
 * origin production already trusts; the proxy.ts hard guard keeps the relaxed
 * value off real deployments.
 */

import { describe, expect, it } from 'vitest';
import { buildConnectSrcExtra, SAIGON_RPC_ORIGIN } from './csp';
import { buildCsp, sanitizeNonce } from './csp-config';

const WS = 'wss://ws.cryptoduels.gg';

describe('buildConnectSrcExtra', () => {
  it('CSP-1 — integration mode allows the Saigon RPC origin (browser reads) + localhost', () => {
    const extra = buildConnectSrcExtra(true, true, WS);
    expect(extra).toContain(SAIGON_RPC_ORIGIN);
    expect(extra).toContain('http://localhost:*');
  });

  it('CSP-1b — integration mode allows a remote worker when one is configured', () => {
    // The Saigon E2E can drive the UI against the deployed worker. Without this the
    // socket is blocked by the policy, and the failure looks like the worker being
    // down rather than like a CSP rejection.
    const remote = 'wss://worker-production-93ca.up.railway.app';
    const extra = buildConnectSrcExtra(true, true, remote);
    expect(extra).toContain(remote);
    // The local allowances stay: the harness still talks to its wallet bridges.
    expect(extra).toContain('http://localhost:*');
  });

  it('CSP-1c — a local worker adds nothing, so the default policy is unchanged', () => {
    const extra = buildConnectSrcExtra(true, true, 'ws://localhost:8080');
    expect(extra).not.toContain('ws://localhost:8080');
  });

  it('CSP-2 — dev mode allows the Saigon RPC origin + localhost', () => {
    const extra = buildConnectSrcExtra(false, false, WS);
    expect(extra).toContain(SAIGON_RPC_ORIGIN);
    expect(extra).toContain('http://localhost:*');
  });

  it('CSP-3 — production allowlist is byte-identical (exact snapshot guard)', () => {
    // Membership checks give false confidence: a refactor that silently drops
    // the WalletConnect origins would still pass. Pin the exact string so
    // any accidental edit to the production allowlist fails loudly.
    const extra = buildConnectSrcExtra(true, false, WS);
    expect(extra).toBe(
      [
        WS,
        'https://api.roninchain.com',
        SAIGON_RPC_ORIGIN,
        'https://x.skymavis.com',
        'wss://relay.walletconnect.org',
        'wss://relay.walletconnect.com',
        'https://verify.walletconnect.org',
        'https://verify.walletconnect.com',
        'https://rpc.walletconnect.org',
      ].join(' '),
    );
    expect(extra).not.toContain('localhost');
  });
});

describe('buildCsp trusted-types directive', () => {
  it('CSP-5 — production CSP allows Vercel SSO manifest (manifest-src)', async () => {
    // Regression 2026-08-21: Vercel Analytics loads its web manifest from
    // https://vercel.com/sso-api?... When manifest-src is absent the browser
    // falls back to default-src 'self' and blocks it, spamming console errors.
    // Vercel analytics is non-functional without it. Whitelist is narrow:
    // 'self' (own manifest) + vercel.com (SSO manifest) only — no wildcards.
    const { cspHeader } = await buildCsp(true, false, 'wss://ws.cryptoduels.gg');
    expect(cspHeader).toContain(`manifest-src 'self' https://vercel.com`);
  });

  it('CSP-4 — production CSP does NOT emit require-trusted-types-for script (breaks Turbopack)', async () => {
    // Regression 2026-08-21: `require-trusted-types-for 'script'` forces every
    // `script.src` assignment through a TrustedScriptURL policy. Next.js 16
    // Turbopack assigns script.src at runtime to load lazy chunks, and the
    // TrustedTypesProvider policy is created in a useEffect AFTER Turbopack
    // starts loading — so chunk loading is blocked and global-error.tsx shows
    // on every route. See PR #1043.
    const { trustedTypesReportOnly } = await buildCsp(true, false, 'wss://ws.cryptoduels.gg');
    expect(trustedTypesReportOnly).not.toContain('require-trusted-types-for');
    // The relaxed directive still protects DOM sinks.
    expect(trustedTypesReportOnly).toContain('trusted-types default react react-dom');
  });
});

describe('sanitizeNonce', () => {
  it('accepts a base64/base64url nonce of at least 128 bits (24 chars)', () => {
    expect(sanitizeNonce('Rk9vYmFyMTIzNDU2Nzg5MA==')).toBe('Rk9vYmFyMTIzNDU2Nzg5MA==');
    // base64url alphabet (charset guard; 18 chars > 16-char minimum)
    expect(sanitizeNonce('aZ09-_aZ09-_aZ09-_')).toBe('aZ09-_aZ09-_aZ09-_');
  });

  it('rejects a nonce with unsafe characters (header injection / cache poisoning)', () => {
    expect(() => sanitizeNonce('bad; nonce')).toThrow(/SECURITY/);
    expect(() => sanitizeNonce('bad\r\nX-Injected: 1')).toThrow(/SECURITY/);
    expect(() => sanitizeNonce('"quote"')).toThrow(/SECURITY/);
  });

  it('rejects a nonce shorter than 128 bits', () => {
    expect(() => sanitizeNonce('short')).toThrow(/SECURITY/);
  });
});
