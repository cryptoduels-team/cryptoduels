/**
 * Stryker killer suites for clients.ts — part 1b (KG follow-up #2).
 */

import { describe, expect, it, vi } from 'vitest';
import type { Config } from '../config.js';
import { logger } from '../logger.js';
import {
  buildRpcUrls,
  createClients,
  startChainIdWatch,
  validateRpcFallbackUrls,
} from './clients.js';

type BuildConfig = (chainId: number) => Config;
const buildConfig: BuildConfig = (chainId) =>
  ({
    chainId,
    operatorPrivateKey: '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80',
    roninRpcUrl: 'http://localhost:8545',
    roninWsUrl: '',
    roninWsApiKey: '',
  }) as unknown as Config;

describe('Stryker mutation coverage — clients.ts (KG follow-up #2)', () => {
  it('L60-71: startChainIdWatch warns on error, stop() clears the interval, drift once per episode', async () => {
    vi.useFakeTimers();
    let chainId: number | Promise<number> = 1 as number | Promise<number>; // drift first
    const onDrift = vi.fn();
    const throwingClient = { getChainId: vi.fn(() => Promise.resolve(chainId)) };
    const warnSpy = vi.spyOn(logger, 'warn');
    const watcher = startChainIdWatch(throwingClient as never, 202601, {
      intervalMs: 50,
      onDrift,
    });
    await vi.advanceTimersByTimeAsync(60);
    // drift fired exactly once for this episode
    expect(onDrift).toHaveBeenCalledTimes(1);
    // recovery resets the latch: drift again → fired AGAIN
    chainId = 202601;
    await vi.advanceTimersByTimeAsync(60);
    chainId = 5;
    await vi.advanceTimersByTimeAsync(60);
    expect(onDrift).toHaveBeenCalledTimes(2);
    // error path arms the catch warn (no throw kills the timer)
    throwingClient.getChainId.mockRejectedValue(new Error('rpc down'));
    await vi.advanceTimersByTimeAsync(60);
    expect(warnSpy).toHaveBeenCalledWith('rpc:chain_watch_error', expect.anything());
    const callsAfterStop = warnSpy.mock.calls.length;
    watcher.stop(); // clearInterval kills the arm
    await vi.advanceTimersByTimeAsync(60);
    expect(warnSpy.mock.calls.length).toBe(callsAfterStop);
    vi.useRealTimers();
  });

  it('L97: password-only URL and plain host — both userinfo branches pinned', () => {
    // (username || password): username-only, password-only, neither.
    expect(validateRpcFallbackUrls('https://user@rpc.example').invalid).toHaveLength(1);
    expect(validateRpcFallbackUrls('https://x:secret@rpc.example').invalid).toHaveLength(1);
    expect(validateRpcFallbackUrls('https://rpc.example').invalid).toHaveLength(0);
  });

  it('L101/L102: null is unset; blank entries skipped', () => {
    expect(validateRpcFallbackUrls(null as unknown as string)).toEqual({ valid: [], invalid: [] });
    const r = validateRpcFallbackUrls('  ,  ,https://rpc.example');
    expect(r.invalid).toHaveLength(0);
    expect(r.valid).toEqual(['https://rpc.example']);
  });

  it('L107: || mutant phone-home — password-only rejected too', () => {
    expect(validateRpcFallbackUrls('https://a:pw@rpc.example').invalid).toHaveLength(1);
  });

  it('L112/L113: unparseable row keeps <no-host> placeholder in both fields', () => {
    const r = validateRpcFallbackUrls('not a url');
    expect(r.invalid[0].host).toBe('<no-host>');
    expect(r.invalid[0].url).toBe('https://<no-host>');
  });

  it('L131-132: buildRpcUrls trims AND dedupes (both clauses live)', () => {
    expect(buildRpcUrls('https://a', ' https://a ,https://b')).toEqual(['https://a', 'https://b']);
    // empty entries contribute NOTHING (length-0 clause live):
    expect(buildRpcUrls('https://a', '  ')).toEqual(['https://a']);
    // exact duplicate after trim collapses (seen.has clause live):
    expect(buildRpcUrls('https://a', 'https://a')).toEqual(['https://a']);
  });

  it('L177: 3 valid fallbacks log fallbackCount 3 (never clamped to 0)', () => {
    const infoSpy = vi.spyOn(logger, 'info');
    const config = {
      ...buildConfig(202601),
      roninRpcFallbackUrls: 'https://f1.example,https://f2.example,https://f3.example',
    } as unknown as Config;
    createClients(config);
    const payload = infoSpy.mock.calls.find(([a]) => a === 'rpc:endpoints')![1] as Record<
      string,
      unknown
    >;
    expect(payload.fallbackCount).toBe(3);
    expect(payload.fallbacks).toHaveLength(3);
    expect(JSON.stringify(payload)).toContain('f2.example');
    infoSpy.mockRestore();
  });

  it('L180/L225: wss with key → wss; wss with undefined key → wss (optional)', () => {
    const infoSpy = vi.spyOn(logger, 'info');
    const config = {
      ...buildConfig(202601),
      roninWsUrl: 'wss://ws.example',
      roninWsApiKey: 'WSKEY',
    } as unknown as Config;
    const clients = createClients(config);
    const payload = infoSpy.mock.calls.find(([a]) => a === 'rpc:endpoints')![1] as Record<
      string,
      unknown
    >;
    expect(payload.ws).toBe('wss');
    expect(clients.wsPublicClient).toBeDefined();
    // undefined key path: the client still builds (buildWsUrl returns the raw
    // URL when apiKey is falsy), which is the honest ws state.
    const config2 = {
      ...buildConfig(202601),
      roninWsUrl: 'wss://ws.example',
      roninWsApiKey: undefined,
    } as unknown as Config;
    const clients2 = createClients(config2);
    expect(clients2.wsPublicClient).toBeDefined();
    infoSpy.mockRestore();
  });

  it('L277/L279: non-wss ws URL logs dropped-invalid, single-endpoint wallet transport ok', () => {
    const infoSpy = vi.spyOn(logger, 'info');
    const config = {
      ...buildConfig(202601),
      roninWsUrl: 'ws://bad.example', // non-wss
      roninRpcFallbackUrls: '',
    } as unknown as Config;
    const clients = createClients(config);
    const payload = infoSpy.mock.calls.find(([a]) => a === 'rpc:endpoints')![1] as Record<
      string,
      unknown
    >;
    expect(payload.ws).toBe('dropped-invalid');
    expect(clients.walletClient).toBeDefined();
    infoSpy.mockRestore();
  });

  it('L211/L213: wallet transport branch mirrors the public transport (3 endpoints, no throw)', () => {
    const infoSpy = vi.spyOn(logger, 'info');
    const config = {
      ...buildConfig(202601),
      roninRpcFallbackUrls: 'https://f1.example,https://f2.example',
    } as unknown as Config;
    const clients = createClients(config);
    expect(clients.walletClient).toBeDefined();
    expect(clients.publicClient).toBeDefined();
    infoSpy.mockRestore();
  });
});
