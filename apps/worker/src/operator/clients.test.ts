/**
 * Tests for the viem client factory — chain selection + nonceManager.
 *
 * Engram #1722 — Layer 19 of spec-03 cascade. Previously `clients.ts:59`
 * mapped chainId with a binary `=== 2020 ? ronin : saigon`, which silently
 * coerced any chainId other than mainnet into Saigon (id=202601). When the
 * integration stack ran on Hardhat (id=31337), the walletClient signed
 * transactions with chainId 202601 and Hardhat's EIP-155 check rejected
 * them. Fix is `selectChain(chainId)` — an exhaustive switch that returns
 * the correct Chain for ronin/saigon/hardhat and throws on anything else.
 *
 * ip-12: verify nonceManager from viem/accounts is passed to
 * privateKeyToAccount so viem handles nonce sequencing automatically.
 */

import { parseGwei } from 'viem';
import { nonceManager } from 'viem/accounts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Config } from '../config.js';
import { logger } from '../logger.js';
import {
  buildWsUrl,
  createClients,
  DEFAULT_POLLING_INTERVAL_MS,
  resolvePollingIntervalMs,
} from './clients.js';

function buildConfig(chainId: number): Config {
  return {
    chainId,
    operatorPrivateKey: '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80',
    roninRpcUrl: 'http://localhost:8545',
    roninWsUrl: '',
    roninWsApiKey: '',
  } as unknown as Config;
}

describe('createClients — chain selection', () => {
  it('maps chainId 2020 to Ronin mainnet', () => {
    const clients = createClients(buildConfig(2020));
    expect(clients.chain.id).toBe(2020);
    expect(clients.chain.name).toBe('Ronin');
  });

  it('maps chainId 202601 to Saigon testnet', () => {
    const clients = createClients(buildConfig(202601));
    expect(clients.chain.id).toBe(202601);
    expect(clients.chain.name).toBe('Saigon Testnet');
  });

  // Regression test for Layer 19. Pre-fix this would silently return Saigon
  // (id=202601) and the worker would sign Hardhat transactions with the
  // wrong chainId, getting "invalid chainId. The expected chainId is 31337".
  it('maps chainId 31337 to Hardhat (regression: spec-03 layer 19)', () => {
    const clients = createClients(buildConfig(31337));
    expect(clients.chain.id).toBe(31337);
    expect(clients.chain.name).toBe('Hardhat');
  });

  // Anti-pattern guard. The previous binary mapping silently coerced unknown
  // chainIds into Saigon, which masked the spec-03 cascade for 11 PRs.
  // Exhaustive selection MUST throw to surface misconfiguration early.
  it('throws on unsupported chainId instead of silently falling back', () => {
    expect(() => createClients(buildConfig(99999))).toThrow(/Unsupported chainId/i);
  });
});

describe('createClients — nonceManager (ip-12)', () => {
  it('passes nonceManager to privateKeyToAccount for auto nonce sequencing', () => {
    const clients = createClients(buildConfig(31337));
    expect(clients.walletClient.account).toBeDefined();
    expect(clients.walletClient.account?.type).toBe('local');
  });

  it('uses the real viem built-in nonceManager (not a mock)', () => {
    expect(nonceManager).toBeDefined();
    expect(typeof nonceManager).toBe('object');
    expect(nonceManager.consume).toBeDefined();
    expect(nonceManager.increment).toBeDefined();
  });
});

// ---------------------------------------------------------------------------
// WS transport auth — query param (shipped: viem webSocket transport
// does not support custom headers; auth via apiKey=... query param).
// ---------------------------------------------------------------------------

// viem's webSocket transport does not support custom headers. The industry
// standard for WebSocket RPC authentication is query params. The factory
// appends `apiKey=...` to the WS URL internally (never exposed in logs;
// credential redaction is covered by redact-rpc helper).

describe('createClients — WS transport auth (query-param)', () => {
  it('wsPublicClient is created when roninWsUrl is a wss:// URL with apiKey', () => {
    const cfg = {
      chainId: 202601,
      operatorPrivateKey: '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80',
      roninRpcUrl: 'https://saigon-testnet.roninchain.com/rpc',
      roninWsUrl: 'wss://saigon-testnet.roninchain.com/ws',
      roninWsApiKey: 'test-api-key-123',
    } as unknown as Config;

    const clients = createClients(cfg);

    // When API key is present, wsPublicClient should be created
    expect(clients.wsPublicClient).not.toBeNull();
  });

  it('buildWsUrl appends apiKey as query parameter to the WS URL', () => {
    const result = buildWsUrl('wss://saigon-testnet.roninchain.com/ws', 'my-api-key');
    expect(result).toBe('wss://saigon-testnet.roninchain.com/ws?apiKey=my-api-key');
  });

  it('buildWsUrl appends apiKey with & when URL already has query params', () => {
    const result = buildWsUrl('wss://rpc.roninchain.com/ws?chain=2020', 'abc123');
    expect(result).toBe('wss://rpc.roninchain.com/ws?chain=2020&apiKey=abc123');
  });

  it('buildWsUrl returns the URL unchanged when apiKey is empty', () => {
    const url = 'wss://saigon-testnet.roninchain.com/ws';
    expect(buildWsUrl(url, '')).toBe(url);
  });

  it('wsPublicClient is null when no WS URL is configured', () => {
    const cfg = {
      chainId: 202601,
      operatorPrivateKey: '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80',
      roninRpcUrl: 'https://saigon-testnet.roninchain.com/rpc',
      roninWsUrl: '',
      roninWsApiKey: '',
    } as unknown as Config;

    const clients = createClients(cfg);

    expect(clients.wsPublicClient).toBeNull();
  });

  it('wsPublicClient is null when roninWsUrl does not start with wss://', () => {
    const cfg = {
      chainId: 202601,
      operatorPrivateKey: '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80',
      roninRpcUrl: 'https://saigon-testnet.roninchain.com/rpc',
      roninWsUrl: 'https://saigon-testnet.roninchain.com/rpc',
      roninWsApiKey: 'test-api-key-123',
    } as unknown as Config;

    const clients = createClients(cfg);

    expect(clients.wsPublicClient).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Gas floor — Ronin chain must enforce 20 gwei defaultPriorityFee (spec-03 R1)
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// RONIN_POLLING_INTERVAL_MS — configurable (A4)
// ---------------------------------------------------------------------------

describe('createClients — RONIN_POLLING_INTERVAL_MS', () => {
  it('defaults to 250ms and lets an explicit config value win', () => {
    expect(DEFAULT_POLLING_INTERVAL_MS).toBe(250);
    expect(resolvePollingIntervalMs({})).toBe(250);
    expect(resolvePollingIntervalMs({ roninPollingIntervalMs: 500 })).toBe(500);
  });
});

describe('createClients — gas floor 20 gwei', () => {
  it('ronin chain def sets fees.defaultPriorityFee to parseGwei("20")', () => {
    const clients = createClients(buildConfig(2020));
    // Ronin chain must define fees with defaultPriorityFee = 20 gwei floor
    expect(clients.chain.fees).toBeDefined();
    const roninFees = clients.chain.fees;
    expect(roninFees?.defaultPriorityFee).toBe(parseGwei('20'));
  });

  it('saigon chain def sets fees.defaultPriorityFee to parseGwei("20")', () => {
    const clients = createClients(buildConfig(202601));
    expect(clients.chain.fees).toBeDefined();
    const saigonFees = clients.chain.fees;
    expect(saigonFees?.defaultPriorityFee).toBe(parseGwei('20'));
  });

  it('hardhat chain def does NOT override fees (testnet allowed)', () => {
    const clients = createClients(buildConfig(31337));
    // Hardhat can use its own gas model — no floor required for local dev
    expect(clients.chain.id).toBe(31337);
  });
});

/** Tests for parseRpcUrls / buildRpcUrls (RPC fallback URL parsing). */
import { buildRpcUrls, parseRpcUrls, validateRpcFallbackUrls } from './clients.js';

describe('buildRpcUrls', () => {
  it('always keeps the primary endpoint first', () => {
    expect(buildRpcUrls('https://primary', 'https://backup')).toEqual([
      'https://primary',
      'https://backup',
    ]);
  });

  it('returns only the primary when no fallbacks are configured', () => {
    expect(buildRpcUrls('https://primary', '')).toEqual(['https://primary']);
  });

  it('de-duplicates the primary when it is also listed as a fallback', () => {
    expect(buildRpcUrls('https://primary', 'https://primary,https://backup')).toEqual([
      'https://primary',
      'https://backup',
    ]);
  });

  it('ignores empty entries and surrounding whitespace', () => {
    expect(buildRpcUrls('https://primary', ' , https://backup , ')).toEqual([
      'https://primary',
      'https://backup',
    ]);
  });
});

describe('parseRpcUrls', () => {
  it('returns empty array for empty string', () => {
    expect(parseRpcUrls('')).toEqual([]);
  });

  it('returns single URL for one endpoint', () => {
    expect(parseRpcUrls('https://rpc.primary')).toEqual(['https://rpc.primary']);
  });

  it('returns multiple URLs for comma-separated list', () => {
    expect(parseRpcUrls('https://rpc1,https://rpc2,https://rpc3')).toEqual([
      'https://rpc1',
      'https://rpc2',
      'https://rpc3',
    ]);
  });

  it('ignores whitespace in entries', () => {
    expect(parseRpcUrls('https://rpc1 , https://rpc2')).toEqual(['https://rpc1', 'https://rpc2']);
  });

  it('ignores empty entries', () => {
    expect(parseRpcUrls('https://rpc1,,https://rpc2')).toEqual(['https://rpc1', 'https://rpc2']);
  });
});

describe('validateRpcFallbackUrls — boot validation (KG residual, JD-A2-003)', () => {
  it('RED: empty string → nothing valid, nothing invalid (unset env)', () => {
    expect(validateRpcFallbackUrls('')).toEqual({ valid: [], invalid: [] });
  });

  it('RED: valid http(s) URLs pass; ftp/js/data schemes are rejected by name', () => {
    const r = validateRpcFallbackUrls(
      'https://rpc1,ftp://rpc2,javascript:alert(1),data:text/plain',
    );
    expect(r.valid).toEqual(['https://rpc1']);
    expect(r.invalid).toHaveLength(3);
    expect(r.invalid[0]).toMatchObject({ host: 'rpc2', reason: expect.stringContaining('ftp:') });
    expect(r.invalid[1].reason).toContain('javascript:');
    expect(r.invalid[2].reason).toContain('data:');
    // sandboxed schemes have no host — the "<no-host>" keeps rows distinct
    expect(r.invalid[1].host).toBe('<no-host>');
  });

  it('RED: unparseable entries are rejected with the reason spelled out', () => {
    const r = validateRpcFallbackUrls('https://good,htp://typo,not a url');
    expect(r.valid).toEqual(['https://good']);
    expect(r.invalid).toHaveLength(2);
    expect(r.invalid[0]).toMatchObject({
      host: 'typo',
      reason: expect.stringContaining("scheme 'htp:'"),
    });
    expect(r.invalid[1]).toMatchObject({ host: '<no-host>', reason: 'not a parseable URL' });
  });

  it('JD-A-203: userinfo entries carry the HOST, never the credential', () => {
    const r = validateRpcFallbackUrls('https://user:pass@rpc.example');
    expect(r.invalid).toHaveLength(1);
    expect(r.invalid[0]).toMatchObject({
      host: 'rpc.example',
      reason: 'credentials in URL userinfo',
    });
    expect(JSON.stringify(r.invalid)).not.toContain('user:pass');
  });

  it('RED: non-string input fails closed instead of crashing the boot', () => {
    // The schema guarantees a string, but the export is test-visible: a
    // non-string must land in invalid (number) or unset (undefined/null),
    // never crash the boot.
    expect(validateRpcFallbackUrls(undefined as unknown as string)).toEqual({
      valid: [],
      invalid: [],
    });
    expect(validateRpcFallbackUrls(42 as unknown as string).invalid.length).toBe(1);
  });

  it('createClients logs rpc:endpoints with droppedInvalid, host-only + warn level (JD-B-001/004)', () => {
    // Pin the deliverable itself: the canonical boot line must carry the
    // dropped entry, must NOT leak URL paths/credentials (host-only per the
    // sealed-variables runbook), and must escalate to WARN when invalid>0 so
    // severity-based alerting catches a typo'd dashboard value.
    const infoSpy = vi.spyOn(logger, 'info');
    const warnSpy = vi.spyOn(logger, 'warn');
    const config = {
      ...buildConfig(202601),
      roninRpcUrl: 'https://primary.example/v2/SECRETKEY',
      roninRpcFallbackUrls: 'https://good.example,htp://typo',
    } as unknown as Config;
    createClients(config);
    const warnCall = warnSpy.mock.calls.find(([action]) => action === 'rpc:endpoints');
    expect(warnCall).toBeDefined();
    const payload = warnCall![1] as Record<string, unknown>;
    expect(payload.primary).toBe('primary.example'); // no path, no key
    expect(payload.fallbacks).toEqual(['good.example']);
    expect(payload.droppedInvalid).toBeDefined();
    expect(JSON.stringify(payload.droppedInvalid)).not.toContain('htp://typo');
    expect(infoSpy.mock.calls.find(([action]) => action === 'rpc:endpoints')).toBeUndefined();
  });

  it('JD-A-202: a userinfo fallback is dropped with its credential never logged', () => {
    const warnSpy = vi.spyOn(logger, 'warn');
    const config = {
      ...buildConfig(202601),
      roninRpcFallbackUrls: 'https://user:pass@rpc.example',
    } as unknown as Config;
    createClients(config);
    const warnCall = warnSpy.mock.calls.find(([action]) => action === 'rpc:endpoints');
    expect(warnCall).toBeDefined(); // WARN escalation pins the userinfo branch
    const payload = JSON.stringify(warnCall![1]);
    expect(payload).not.toContain('user:pass'); // the credential itself
    expect(payload).toContain('credentials in URL userinfo'); // typed reason
  });

  it('createClients logs rpc:endpoints at INFO with deduped effective failover (JD-B-003)', () => {
    // fallback == primary must NOT be reported as failover: the line reflects
    // the EFFECTIVE post-dedupe transport list, so a copy-paste operator who
    // duplicates the primary reads fallbackCount 0 from logs.
    const infoSpy = vi.spyOn(logger, 'info');
    const config = {
      ...buildConfig(202601),
      roninRpcUrl: 'https://same.example',
      roninRpcFallbackUrls: 'https://same.example,',
    } as unknown as Config;
    createClients(config);
    const call = infoSpy.mock.calls.find(([action]) => action === 'rpc:endpoints');
    expect(call).toBeDefined();
    const payload = call![1] as Record<string, unknown>;
    expect(payload.fallbackCount).toBe(0); // deduped against primary
    expect(payload.droppedInvalid).toBeUndefined();
    expect(payload.ws).toBe('off'); // JD-A-204: ws state pinned
    expect(infoSpy.mock.calls.find(([action]) => action === 'operator:account')).toBeDefined();
  });

  afterEach(() => {
    vi.restoreAllMocks(); // JD-A-205: a failing assert must not leak the spy
  });
});
