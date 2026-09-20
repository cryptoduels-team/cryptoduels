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
 */
import { describe, expect, it } from 'vitest';

import type { Config } from '../config.js';
import { createClients } from '../operator/clients.js';

function buildWsConfig(overrides: Partial<Config> = {}): Config {
  return {
    chainId: 202601,
    operatorPrivateKey: '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80',
    roninRpcUrl: 'https://saigon-testnet.roninchain.com/rpc',
    roninWsUrl: 'wss://saigon-testnet.roninchain.com/ws',
    roninWsApiKey: 'test-api-key-123',
    ...overrides,
  } as unknown as Config;
}

describe('WS transport auth', () => {
  it('wsPublicClient is created when roninWsUrl is wss:// with apiKey', () => {
    const cfg = buildWsConfig();
    const clients = createClients(cfg);
    expect(clients.wsPublicClient).not.toBeNull();
  });

  it('wsPublicClient is null when no WS URL is configured', () => {
    const cfg = buildWsConfig({ roninWsUrl: '' });
    const clients = createClients(cfg);
    expect(clients.wsPublicClient).toBeNull();
  });

  it('wsPublicClient is null when roninWsUrl does not start with wss://', () => {
    const cfg = buildWsConfig({ roninWsUrl: 'https://example.com/rpc' });
    const clients = createClients(cfg);
    expect(clients.wsPublicClient).toBeNull();
  });
});
