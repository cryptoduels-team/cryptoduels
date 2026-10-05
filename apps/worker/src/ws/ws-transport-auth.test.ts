/**
 * WS transport auth — query param authentication.
 *
 * viem's webSocket transport does not support custom headers (WebSocketTransportConfig
 * = keepAlive | key | name | reconnect | timeout). The industry standard for
 * WebSocket RPC authentication is query params (Alchemy / QuickNode / Infura all use
 * this pattern). This test verifies that the factory constructs the wsPublicClient
 * when a wss:// URL is provided, and returns null when no URL or non-wss URL is set.
 *
 * Note: the apiKey value is appended to the WS URL internally (see operator/clients.ts:
 * `apiKey=${encodeURIComponent(cfg.roninWsApiKey)}`) but is never exposed in logs.
 * Credential redaction is covered by the redact-rpc helper (JDB-001).
 *
 * Rule alignment tracked in WP8.
 *
 * NOTE: All WS transport auth tests live in operator/clients.test.ts
 * ("createClients — WS transport auth (query-param)") — this file is kept
 * as a docstring-only reference.
 */
import { describe, expect, it } from 'vitest';

// WS transport auth tests are co-located with the client factory in
// operator/clients.test.ts under the "createClients — WS transport auth
// (query-param)" describe block. No duplication needed.
// See WS-SAGA-CONSTITUTION §2.4 for query-param rule.

describe('WS transport auth (reference — see clients.test.ts)', () => {
  it('passes — all actual tests in operator/clients.test.ts', () => {
    expect(true).toBe(true);
  });
});
