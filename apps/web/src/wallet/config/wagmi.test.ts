/**
 * Tests for `IS_INTEGRATION` discriminator and `createIntegrationConfig` chain
 * selection. The modules read `process.env` at top-level, so each test stubs
 * env vars with `vi.stubEnv` + `vi.resetModules()` and dynamically re-imports
 * to observe the new value.
 *
 * The IS_INTEGRATION tests re-import the lightweight `./is-integration` module
 * (no viem/wagmi graph) so they stay fast. The CFG tests must re-import the
 * heavy `./wagmi` module to build the config; under full-suite transform
 * contention that cold import can exceed the 5s default, so they carry an
 * explicit 20s timeout (engram #1755 — IS-1 used to time out re-importing the
 * full graph; the discriminator was extracted to fix that root cause). The
 * functional fallback-wiring tests (CFG-1d/1e) exercise an already-warm
 * import and keep a 10s timeout.
 *
 * Env handling uses `vi.stubEnv` / `vi.unstubAllEnvs` (the same pattern as
 * env.test.ts) — NEVER reassign `process.env`. With `pool: 'forks'`, test
 * files share a worker process, so reassigning the `process.env` reference
 * corrupts Vitest's env bookkeeping and leaks state across files (engram
 * #1755 — IS-1 flaked order-dependently). `unstubAllEnvs` in beforeEach
 * restores the baseline (config sets only NEXT_PUBLIC_MOCK_MODE), undoing any
 * stub leaked by a prior file, so absence-relying tests (IS-3/4/5) are robust.
 *
 * Backward compatibility: pre-existing F2-P0 hardhat specs only set
 * `NEXT_PUBLIC_CHAIN_ID='31337'` (no `NEXT_PUBLIC_INTEGRATION_MODE`). The legacy
 * branch in `IS_INTEGRATION` must keep them green.
 */

import type { Transport } from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Mock tanto-widget getDefaultConfig for configuration tests.
// Typed as Parameters<typeof getDefaultConfig>[0] so the shape is caught by TS
// if tanto-widget changes its options interface (engram daily-review fix).
vi.mock('@sky-mavis/tanto-widget', () => ({
  getDefaultConfig: vi.fn(
    (opts: Parameters<typeof import('@sky-mavis/tanto-widget').getDefaultConfig>[0]) => ({
      chains: [],
      connectors: [],
      ...opts,
    }),
  ),
  darkTheme: vi.fn(() => ({})),
}));

beforeEach(() => {
  vi.resetModules();
  // Restore the env baseline, dropping any NEXT_PUBLIC_* stub leaked by a
  // prior test file sharing this worker process.
  vi.unstubAllEnvs();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('IS_INTEGRATION discriminator', () => {
  it('IS-1 — true when NEXT_PUBLIC_INTEGRATION_MODE=true (hardhat chain id)', async () => {
    vi.stubEnv('NEXT_PUBLIC_INTEGRATION_MODE', 'true');
    vi.stubEnv('NEXT_PUBLIC_CHAIN_ID', '31337');
    const { IS_INTEGRATION } = await import('./is-integration');
    expect(IS_INTEGRATION).toBe(true);
  });

  it('IS-2 — true when NEXT_PUBLIC_INTEGRATION_MODE=true and chain id is Saigon (202601)', async () => {
    vi.stubEnv('NEXT_PUBLIC_INTEGRATION_MODE', 'true');
    vi.stubEnv('NEXT_PUBLIC_CHAIN_ID', '202601');
    const { IS_INTEGRATION } = await import('./is-integration');
    expect(IS_INTEGRATION).toBe(true);
  });

  it('IS-3 — false in Saigon production (chain id 202601, no INTEGRATION_MODE flag)', async () => {
    vi.stubEnv('NEXT_PUBLIC_CHAIN_ID', '202601');
    const { IS_INTEGRATION } = await import('./is-integration');
    expect(IS_INTEGRATION).toBe(false);
  });

  it('IS-4 — backward-compat: chain id 31337 alone activates integration mode (legacy hardhat specs)', async () => {
    vi.stubEnv('NEXT_PUBLIC_CHAIN_ID', '31337');
    const { IS_INTEGRATION } = await import('./is-integration');
    expect(IS_INTEGRATION).toBe(true);
  });

  it('IS-5 — false in Ronin mainnet (chain id 2020)', async () => {
    vi.stubEnv('NEXT_PUBLIC_CHAIN_ID', '2020');
    const { IS_INTEGRATION } = await import('./is-integration');
    expect(IS_INTEGRATION).toBe(false);
  });
});

describe('createIntegrationConfig chain selection', () => {
  it('CFG-1 — chain id 31337 selects Hardhat Local', async () => {
    vi.stubEnv('NEXT_PUBLIC_INTEGRATION_MODE', 'true');
    vi.stubEnv('NEXT_PUBLIC_CHAIN_ID', '31337');
    const { getWagmiConfig } = await import('./wagmi');
    const config = getWagmiConfig();
    expect(config.chains[0].id).toBe(31337);
  }, 20_000);

  it('CFG-1b — the wallet receives the resolved redirect URI as appUrl', async () => {
    // Explicit mainnet chain, so IS_INTEGRATION is false by construction rather
    // than by whatever a previous test file happened to leave in the environment.
    vi.stubEnv('NEXT_PUBLIC_CHAIN_ID', '2020');
    const { getDefaultConfig } = await import('@sky-mavis/tanto-widget');
    const { getWagmiConfig, REDIRECT_URL } = await import('./wagmi');
    getWagmiConfig();
    // jsdom has a window, so the origin arm is the one in play here; the env and
    // SITE_URL fallbacks are covered in redirect-url.test.ts. Pinning the value
    // keeps this test honest if the origin arm ever stops being consulted.
    expect(REDIRECT_URL).toBe('http://localhost:3000');
    // Proves the resolved constant is what reaches appMetadata.appUrl. It cannot
    // tell "passes the resolver's output" from "passes an equal literal"; that
    // distinction belongs to redirect-url.test.ts.
    expect(getDefaultConfig).toHaveBeenCalledWith(
      expect.objectContaining({
        appMetadata: expect.objectContaining({ appUrl: REDIRECT_URL }),
      }),
    );
  }, 20_000);

  it('CFG-1c — the production config wires both chains, their transports and the singleton', async () => {
    vi.stubEnv('NEXT_PUBLIC_CHAIN_ID', '2020');
    const { getDefaultConfig } = await import('@sky-mavis/tanto-widget');
    const { getWagmiConfig } = await import('./wagmi');
    const config = getWagmiConfig();

    expect(config.chains.map((chain) => chain.id)).toEqual([2020, 202601]);
    // Flashblocks preconfirmations (R12): both chains carry the Experimental
    // preconfirmation flag — reads default to the 'pending' block tag and
    // resolve against the sequencer's ~250ms partial blocks.
    expect(config.chains.map((chain) => chain.experimental_preconfirmationTime)).toEqual([
      250, 250,
    ]);
    // Both explicit transports. Omitting one sends reads to the sunset Skynet
    // default that viem would otherwise use, which fails with no error.
    expect(getDefaultConfig).toHaveBeenCalledWith(
      expect.objectContaining({
        transports: expect.objectContaining({
          2020: expect.anything(),
          202601: expect.anything(),
        }),
      }),
    );

    // The memoised singleton keeps the connector reference stable; recreating the
    // config on every call would cycle wallet connections.
    expect(getWagmiConfig()).toBe(config);
  }, 20_000);

  it('CFG-1d — saigon transport upgrades to a fallback chain when NEXT_PUBLIC_SAIGON_RPC_FALLBACK_URLS is set', async () => {
    vi.resetModules();
    vi.stubEnv('NEXT_PUBLIC_CHAIN_ID', '2020');
    vi.stubEnv(
      'NEXT_PUBLIC_SAIGON_RPC_FALLBACK_URLS',
      'https://ronin-saigon.drpc.org, https://backup.example/rpc',
    );
    const { getWagmiConfig } = await import('./wagmi');
    const config = getWagmiConfig();

    // Functional pin (R1 dedupe — the previous expect.anything() assertion
    // could not fail on any meaningful edit): instantiate the saigon transport
    // against a scripted fetch where the PRIMARY endpoint 400s and the fallback
    // answers 200. The response must come from the fallback URL — that is the
    // whole point of the wiring; viem's own tests cover fallback internals,
    // this pins that OUR config actually builds one.
    const transport = (config as unknown as { transports: Record<number, Transport> })
      .transports[202601];
    const seenUrls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
        const target = typeof url === 'string' ? url : url.toString();
        seenUrls.push(target);
        const body = JSON.parse(String(init?.body ?? '{}')) as { id: number; method: string };
        if (target.includes('roninchain.com')) {
          return new Response('bad gateway', {
            status: 400,
            headers: { 'content-type': 'application/json' },
          });
        }
        if (body.method === 'eth_chainId') {
          return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: '0x7e2' }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        return new Response('unhandled', { status: 500 });
      }),
    );
    const { request } = transport({ chain: undefined });
    const chainId = (await request({ method: 'eth_chainId' })) as string;
    expect(chainId).toBe('0x7e2');
    expect(seenUrls.some((u) => u.includes('ronin-saigon.drpc.org'))).toBe(true);
    vi.unstubAllGlobals();
  }, 10_000);

  it('CFG-1e — an empty/whitespace fallback env leaves the plain http transport (no degenerate fallback)', async () => {
    vi.resetModules();
    vi.stubEnv('NEXT_PUBLIC_CHAIN_ID', '2020');
    vi.stubEnv('NEXT_PUBLIC_SAIGON_RPC_FALLBACK_URLS', ' , ');
    const { getWagmiConfig } = await import('./wagmi');
    const config = getWagmiConfig();
    // Functional pin (was tautological expect.anything() — R1 dedupe): with an
    // empty parse result the transport must be the PLAIN primary http — a
    // fallback([]) wrapper would be degenerate (nothing to fail over to).
    // Same wire seam as CFG-1d: the primary answers 200, and that must be the
    // only endpoint touched.
    const transport = (config as unknown as { transports: Record<number, Transport> })
      .transports[202601];
    const seenUrls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
        const target = typeof url === 'string' ? url : url.toString();
        seenUrls.push(target);
        const body = JSON.parse(String(init?.body ?? '{}')) as { id: number; method: string };
        if (body.method === 'eth_chainId') {
          return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: '0x7e2' }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        return new Response('unhandled', { status: 500 });
      }),
    );
    const { request } = transport({ chain: undefined });
    await request({ method: 'eth_chainId' });
    expect(seenUrls.length).toBeGreaterThan(0);
    expect(seenUrls.every((u) => u.includes('roninchain.com'))).toBe(true);
    vi.unstubAllGlobals();
  }, 10_000);

  it('CFG-2 — chain id 202601 selects Saigon Testnet (no multicall)', async () => {
    vi.stubEnv('NEXT_PUBLIC_INTEGRATION_MODE', 'true');
    vi.stubEnv('NEXT_PUBLIC_CHAIN_ID', '202601');
    const { getWagmiConfig } = await import('./wagmi');
    const config = getWagmiConfig();
    expect(config.chains[0].id).toBe(202601);
    // Multicall must be disabled on Saigon post OP Stack hardfork (engram #1561).
    expect(config.chains[0].contracts?.multicall3).toBeUndefined();
  }, 20_000);

  it('CFG-3 — unsupported chain id throws explicit error', async () => {
    vi.stubEnv('NEXT_PUBLIC_INTEGRATION_MODE', 'true');
    vi.stubEnv('NEXT_PUBLIC_CHAIN_ID', '99999');
    const { getWagmiConfig } = await import('./wagmi');
    expect(() => getWagmiConfig()).toThrow(/unsupported.*chain/i);
  }, 20_000);

  it('CFG-3b — a malformed fallback endpoint is dropped with a warn: fail-soft, no throw at config build (JD-W-1806)', async () => {
    // The env is OPTIONAL (an optimization): before the fix a typo here threw
    // at config build and took down every interactive route behind the wallet
    // boundary, degrading one fallback endpoint into a dead end. The invalid
    // entry must be dropped with a warn; the valid sibling still serves as the
    // fallback, and the malformed one is never requested (CFG-1d seenUrls seam).
    vi.resetModules();
    vi.stubEnv('NEXT_PUBLIC_CHAIN_ID', '2020');
    vi.stubEnv('NEXT_PUBLIC_SAIGON_RPC_FALLBACK_URLS', 'https://ronin-saigon.drpc.org, not-a-url');
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { getWagmiConfig } = await import('./wagmi');
    const config = getWagmiConfig(); // must NOT throw
    expect(warnSpy).toHaveBeenCalledWith(
      '[env] NEXT_PUBLIC_SAIGON_RPC_FALLBACK_URLS: dropping malformed endpoint not-a-url',
    );
    const transport = (config as unknown as { transports: Record<number, Transport> })
      .transports[202601];
    const seenUrls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
        const target = typeof url === 'string' ? url : url.toString();
        seenUrls.push(target);
        const body = JSON.parse(String(init?.body ?? '{}')) as { id: number; method: string };
        if (target.includes('roninchain.com')) {
          return new Response('bad gateway', {
            status: 400,
            headers: { 'content-type': 'application/json' },
          });
        }
        if (body.method === 'eth_chainId') {
          return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: '0x7e2' }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        return new Response('unhandled', { status: 500 });
      }),
    );
    const { request } = transport({ chain: undefined });
    const chainId = (await request({ method: 'eth_chainId' })) as string;
    expect(chainId).toBe('0x7e2');
    // The valid sibling still fails over, and the malformed entry is never requested.
    expect(seenUrls.some((u) => u.includes('ronin-saigon.drpc.org'))).toBe(true);
    expect(seenUrls.every((u) => !u.includes('not-a-url'))).toBe(true);
    vi.unstubAllGlobals();
    warnSpy.mockRestore();
  }, 20_000);
});

// Note: keylessWalletConfig is passed as an input to getDefaultConfig()
// but is NOT a property on the returned wagmi Config type. It's consumed
// internally by tanto-widget during connector setup, so it cannot be
// asserted on the config object itself. That assertion was removed because
// Config from @wagmi/core has no keylessWalletConfig property.
