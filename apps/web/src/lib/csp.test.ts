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

const WS = 'wss://ws.cryptoduels.gg';

describe('buildConnectSrcExtra', () => {
  it('CSP-1 — integration mode allows the Saigon RPC origin (browser reads) + localhost', () => {
    const extra = buildConnectSrcExtra(true, true, WS);
    expect(extra).toContain(SAIGON_RPC_ORIGIN);
    expect(extra).toContain('http://localhost:*');
  });

  it('CSP-2 — dev mode allows the Saigon RPC origin + localhost', () => {
    const extra = buildConnectSrcExtra(false, false, WS);
    expect(extra).toContain(SAIGON_RPC_ORIGIN);
    expect(extra).toContain('http://localhost:*');
  });

  it('CSP-3 — production allowlist is byte-identical (exact snapshot guard)', () => {
    // Membership checks give false confidence: a refactor that silently drops
    // the WalletConnect/Sentry origins would still pass. Pin the exact string so
    // any accidental edit to the production allowlist fails loudly.
    const extra = buildConnectSrcExtra(true, false, WS);
    expect(extra).toBe(
      [
        WS,
        'https://api.roninchain.com',
        SAIGON_RPC_ORIGIN,
        'https://*.ingest.sentry.io',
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
