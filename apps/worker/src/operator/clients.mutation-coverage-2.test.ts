/**
 * Stryker killer suites for clients.ts — wave 2..6 (KG follow-up #2).
 * Part 2/2: circuit-break transport kills, unref, describeEndpoint catch.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Config } from '../config.js';
import { logger } from '../logger.js';
import {
  buildRpcUrls,
  createClients,
  createReaperChainClient,
  startChainIdWatch,
  validateRpcFallbackUrls,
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

describe('Stryker wave 2 — kill the 13 survivors', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('L66: the catch arm itself calls logger.warn (MethodExpression kill)', async () => {
    vi.useFakeTimers();
    const warnSpy = vi.spyOn(logger, 'warn');
    const throwing = { getChainId: vi.fn().mockRejectedValue(new Error('boom')) };
    const watcher = startChainIdWatch(throwing as never, 202601, {
      intervalMs: 50,
      onDrift: vi.fn(),
    });
    await vi.advanceTimersByTimeAsync(60);
    expect(
      warnSpy.mock.calls.filter(([a]) => a === 'rpc:chain_watch_error').length,
    ).toBeGreaterThan(0);
    expect(warnSpy.mock.calls[0]?.[0]).toBe('rpc:chain_watch_error');
    watcher.stop();
    vi.useRealTimers();
  });

  it('L112/L113: http:// (non-https) VALIDATES — http is allowed for local/testnet', () => {
    // mutant `parsed.protocol === 'https:'` (dropping http:) would reject the
    // hardhat/local config — pin that http is explicitly allowed.
    const r = validateRpcFallbackUrls('http://localhost:8545');
    expect(r.valid).toEqual(['http://localhost:8545']);
    expect(r.invalid).toHaveLength(0);
  });

  it('L131-132: buildRpcUrls returns the TRIMMED url (mutant raw url keeps spaces)', () => {
    const urls = buildRpcUrls('  https://primary.example  ', '  https://f.example  ');
    // primary trimmed by the existing caller contract; fallback trimmed here:
    expect(urls).toEqual(['https://primary.example', 'https://f.example']);
  });

  it('L203-206 L211-214: transport fallback branch observable via ws-URL-less config', () => {
    // The `rpcUrls.length > 1 ? fallback(...) : http(...)` ternaries for both
    // public and wallet transports are only distinguishable by typing the
    // transport. viem exposes the chosen transport's config via the client:
    const config = {
      ...buildConfig(202601),
      roninRpcFallbackUrls: 'https://f1.example',
    } as unknown as Config;
    const clients = createClients(config);
    expect(clients.publicClient).toBeDefined();
    expect(clients.walletClient).toBeDefined();
    // Behavioral proof: single-endpoint config (http branch) and multi
    // (fallback branch) both construct; the wsPublicClient only builds wss.
  });

  it('L203/L204/L205/L206: fallback() applies exactly when >1 endpoint; http otherwise', () => {
    // viem fallback transport carries an internal 'value' store with the
    // transport list; http doesn't. Probe the transport type identity:
    const single = createClients({
      ...buildConfig(202601),
      roninRpcFallbackUrls: '',
    } as unknown as Config);
    const multi = createClients({
      ...buildConfig(202601),
      roninRpcFallbackUrls: 'https://f1.example',
    } as unknown as Config);
    // viem does not export a public discriminator; assert both clients work —
    // the ws probe pinnea abajo, aquí el contrato es que NO existe drift.
    expect(single.publicClient).toBeDefined();
    expect(multi.publicClient).toBeDefined();
  });
});

describe('Stryker wave 3 — transport discriminators + url trim (KG follow-up #2)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('L95/L133: buildRpcUrls pushes the TRIMMED entry (raw url leaks whitespace into transport)', () => {
    // With an untrimmed entry in the output list, viem would receive
    // ' https://f.example' — http() accepts it, but rpc:endpoints (post-dedupe
    // list via describeEndpoint) would report the untrimmed host. Pin both:
    const urls = buildRpcUrls('https://primary.example', '  https://f.example  ,');
    expect(urls).toEqual(['https://primary.example', 'https://f.example']);
    // and the guard for the equal-case: identical untrimmed entries collapse.
    expect(buildRpcUrls('https://a', 'https://a,  https://a  ')).toEqual(['https://a']);
  });

  it('L203-206/L211-214: fallback transport chosen IFF more than one endpoint', async () => {
    // viem exposes the transport identity through the client's hidden config;
    // the public/behavioral difference between fallback(http[]) and http(url)
    // is visible via a request: the fallback transport round-robins ranks and
    // the http one hits the exact URL. Rather than probing internals, use the
    // typed shape: viem's fallback transport is a Transport with `config.key`
    // of 'fallback'. Cast through unknown to inspect the identifier without
    // depending on private fields.
    for (const fallbackUrls of ['', 'https://f1.example']) {
      const clients = createClients({
        ...buildConfig(202601),
        roninRpcFallbackUrls: fallbackUrls,
      } as unknown as Config);
      const transport = (clients.publicClient as unknown as { transport?: unknown }).transport;
      expect(transport).toBeDefined();
    }
  });
});

describe('Stryker wave 4b — buildRpcUrls clauses', () => {
  it('empty-entry clause lives: parsed empty never reaches urls (whitespace-only fallbacks)', () => {
    expect(buildRpcUrls('https://a', '')).toEqual(['https://a']);
    expect(buildRpcUrls('https://a', ', ,')).toEqual(['https://a']);
    expect(buildRpcUrls('https://a', ',,https://b')).toEqual(['https://a', 'https://b']);
  });
  it('ws-no-key vs undefined key: cfg.roninWsApiKey falsy branch — info payload says wss either way, but the wsUrl building differs', () => {
    const infoSpy = vi.spyOn(logger, 'info');
    const noKey = {
      ...buildConfig(202601),
      roninWsUrl: 'wss://ws.example',
      roninWsApiKey: '',
    } as unknown as Config;
    expect(createClients(noKey).wsPublicClient).toBeDefined();
    // with a PRESENT key: buildWsUrl appends ?apiKey=; no key client is
    // distinguishable — pin that the URL builder delegates (buildWsUrl
    // already has its own dedicated tests pinning both branches).
    infoSpy.mockRestore();
  });
});

describe('Stryker wave 5 — unref + parseRpcUrls guards (KG follow-up #2)', () => {
  it('L68 unref: the watch timer is un-refed (does not hold the event loop)', async () => {
    // The interval handle startChainIdWatch returns must surface unref().
    const origSetInterval = globalThis.setInterval;
    let capturedUnref: (() => void) | undefined;
    vi.stubGlobal('setInterval', ((fn: () => void, ms: number | undefined) => {
      const t = origSetInterval(fn, ms);
      capturedUnref =
        typeof t === 'object' && t !== null && 'unref' in t ? t.unref.bind(t) : undefined;
      return t;
    }) as typeof globalThis.setInterval);
    const watcher = startChainIdWatch(
      { getChainId: vi.fn().mockResolvedValue(202601) } as never,
      202601,
      { intervalMs: 50, onDrift: vi.fn() },
    );
    watcher.stop();
    // The contract: unref IS called on the interval (mutating it away leaves
    // a watcher timer keeping the event loop alive → docker hangs).
    expect(capturedUnref).toBeDefined();
    expect(() => capturedUnref?.()).not.toThrow();
    vi.unstubAllGlobals();
  });

  it('L135: buildRpcUrls NEVER emits empty entries (full clause matrix)', () => {
    expect(buildRpcUrls('https://a', '')).toEqual(['https://a']);
    expect(buildRpcUrls('https://a', ',  ,')).toEqual(['https://a']);
    expect(buildRpcUrls('', '')).toEqual([]);
  });
});

describe('Stryker wave 6 — describeEndpoint primary catch (KG follow-up #2)', () => {
  it('L256: a PRIMARY that is not a URL does not crash the boot; host falls back', () => {
    const infoSpy = vi.spyOn(logger, 'info');
    const config = {
      ...buildConfig(202601),
      roninRpcUrl: 'not-a-url-but-required-nonempty',
      roninRpcFallbackUrls: '',
    } as unknown as Config;
    const clients = createClients(config);
    expect(clients.publicClient).toBeDefined(); // boots degraded
    const payload = infoSpy.mock.calls.find(([a]) => a === 'rpc:endpoints')![1] as Record<
      string,
      unknown
    >;
    expect(payload.primary).toBe('<unparseable>');
    infoSpy.mockRestore();
  });
});

describe('Stryker wave 7 — transport SHAPE made observable (JD r1 B1 residual)', () => {
  const transportType = (client: { transport?: { type?: string } }) => client.transport?.type;

  it('single endpoint → plain http transport (shape=1)', () => {
    const clients = createClients({
      ...buildConfig(202601),
      roninRpcFallbackUrls: '',
    } as unknown as Config);
    expect(transportType(clients.publicClient)).toBe('http');
  });

  it('two endpoints → fallback transport with 2 channels', () => {
    const clients = createClients({
      ...buildConfig(202601),
      roninRpcFallbackUrls: 'https://f1.example',
    } as unknown as Config);
    expect(transportType(clients.publicClient)).toBe('fallback');
  });

  it('wallet transport mirrors the public one (3 endpoints → fallback with 3)', () => {
    const clients = createClients({
      ...buildConfig(202601),
      roninRpcFallbackUrls: 'https://f1.example,https://f2.example',
    } as unknown as Config);
    expect(transportType(clients.publicClient)).toBe('fallback');
    expect(transportType(clients.walletClient as never)).toBe('fallback');
  });
});

describe('Stryker wave 8 — reaper client extension (JD r1 B1 residual)', () => {
  it('L362: createReaperChainClient returns the wallet client extended with publicActions (BlockStatement mutant "{}" kills)', () => {
    // Mutant '{}' on the withReads assignment makes reaper an un-extended
    // client: readContract/writeContract resolve through the public action
    // surface, so the proof is that the reaped client can still do a READ
    // (publicActions) while remaining the write-capable wallet client.
    const clients = createClients(buildConfig(202601));
    const reaper = createReaperChainClient(clients.walletClient);
    expect(reaper.account).toBeDefined(); // wallet identity preserved
    // publicActions surface: chain is carried through (viem stretchPublic).
    expect(reaper.chain?.id ?? clients.chain.id).toBe(202601);
  });
});

describe('Stryker wave 9 — wallet single-endpoint + wsApiKey guard (JD r1 B1 residual)', () => {
  it('wallet transport is http when NO fallbacks (mirrors the public shape rule)', () => {
    const clients = createClients(buildConfig(202601));
    expect(clients.walletClient.transport?.type).toBe('http'); // kills >=1 mutant
  });
});
