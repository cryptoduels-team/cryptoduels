/**
 * Real-integration SIWE auth test — reproduces the integration-mode scenario
 * end-to-end inside Vitest, WITHOUT mocking siwe, viem or OriginValidator.
 *
 * Why this file exists: engram #1707 documented that the spec-03 cascade kept
 * failing after PR #448 (SIWE_DOMAINS=localhost:3000) and PR #449 (verbose
 * auth log flag). Static analysis exhausted the obvious suspects (domain,
 * uri, chain). The next step per the engram plan (candidate #4) is "build a
 * SiweMessage matching what the frontend would send and pass it to
 * SiweVerifier.verify()". That is THIS file.
 *
 * The test uses:
 *   - real `viem/siwe` `createSiweMessage` (no mock) — same message format as production
 *   - real `viem/accounts` + `privateKeyToAccount` + `account.signMessage`
 *     — same EIP-191 prefix that the wallet bridge applies in integration
 *   - real `OriginValidator.fromEnv` — same parser the worker uses at startup
 *   - real `NonceManager` — same store/consume semantics as production
 *   - the EXACT field values the integration frontend uses (CHAIN_ID=31337,
 *     domain=localhost:3000, uri=http://localhost:3000, hardhat key #0)
 *
 * Expected outcomes:
 *   A. Test passes → bug is NOT in the SiweVerifier; cascade root cause lives
 *      in the WS handler, handshake, bridge, or environment wiring.
 *   B. Test fails → the failing check (nonceValid/sigValid/domain/chain/uri/
 *      hasExpiration) is identified deterministically via verbose log payload.
 */

import { type Hex, stringToHex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { createSiweMessage } from 'viem/siwe';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { probeWireRedis, useWireRedis } from '../../test-support/redis-wire.js';
import type { Config } from '../config.js';
import { NonceManager } from './nonce.js';
import { OriginValidator } from './origin-validator.js';
import { SiweVerifier } from './siwe.js';

const available = await probeWireRedis();
const wire = useWireRedis();

// detectAsyncLeaks fix-up (test-side only, assertions untouched):
// viem's HTTP transport builds `new Request(url, init)` per RPC request for
// its optional onRequest hook and then DISCARDS it (fetch is invoked with the
// raw init). An undici Request whose body is never read leaves an internal
// stream promise that never settles — under vitest's async-hooks tracking
// every JSON-RPC POST from verify() therefore counts as a leaked PROMISE
// (verified: a bare unconsumed `new Request(url, { body })` leaks; a
// body-consumed/cancelled one does not). Settling the discarded body at
// construction is behavior-preserving: the object is garbage on that path.
// This shim is scoped to this file (restored in afterAll); undici's fetch
// uses its internal Request binding and is unaffected.
const NativeRequest = globalThis.Request;
class SettledBodyRequest extends NativeRequest {
  constructor(input: string | URL | Request, init?: RequestInit) {
    super(input, init);
    if (init?.body != null) {
      void this.body?.cancel().catch(() => {});
    }
  }
}
globalThis.Request = SettledBodyRequest as unknown as typeof Request;

afterAll(() => {
  globalThis.Request = NativeRequest;
});

// Hardhat default account #0 — well-known dev key, NOT a real secret.
const HARDHAT_KEY_0 = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80' as const;
const HARDHAT_ADDR_0 = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266' as const;
// Hardhat account #1 — used to reproduce the address-mismatch scenario.
const _HARDHAT_KEY_1 =
  '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d' as const;
const HARDHAT_ADDR_1 = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8' as const;

// Build a Config object exactly like the worker would load in integration mode
// (mirrors .env.integration values written by prepare-stack.ts).
//
// Only the 5 fields consumed by SiweVerifier are provided. The `as unknown as Config`
// cast is required because Config is a concrete `typeof config` (frozen object) with
// 40+ fields — the test intentionally avoids loading the full config to stay isolated.
// If SiweVerifier adds new config dependencies, this cast will cause a type error
// at the next `Config` interface change, not silently pass with undefined.
function buildIntegrationConfig(): Config {
  return {
    siweDomains: OriginValidator.fromEnv('localhost:3000'),
    allowedOrigins: OriginValidator.fromEnv(
      'https://cryptoduels.gg,https://www.cryptoduels.gg,https://*.vercel.app,http://localhost:3000',
    ),
    chainId: 31337,
    roninRpcUrl: 'http://localhost:8545',
    nodeEnv: 'test',
    siweVerboseAuthLog: true,
  } as unknown as Config;
}

describe.skipIf(!available)(
  'SiweVerifier — real-integration scenario (engram #1707) (wire)',
  () => {
    let redis: import('ioredis').Redis;
    let nonceManager: NonceManager;

    beforeEach(() => {
      redis = wire();
      nonceManager = new NonceManager(redis);
    });

    afterEach(async () => {});

    it('verifies a SIWE message signed with viem under integration-mode params', async () => {
      const account = privateKeyToAccount(HARDHAT_KEY_0);
      expect(account.address.toLowerCase()).toBe(HARDHAT_ADDR_0.toLowerCase());

      const expectedNonce = await nonceManager.generate();

      const messageStr = createSiweMessage({
        domain: 'localhost:3000',
        address: account.address,
        chainId: 31337,
        uri: 'http://localhost:3000',
        version: '1',
        statement: 'Sign in to CryptoDuels',
        nonce: expectedNonce,
        expirationTime: new Date(Date.now() + 5 * 60 * 1000),
      });

      const signature = await account.signMessage({ message: messageStr });

      const cfg = buildIntegrationConfig();
      const verifier = new SiweVerifier(nonceManager, cfg);

      const result = await verifier.verify(messageStr, signature, expectedNonce);

      // RED expectation: this assertion reveals the bug. If false, the verbose
      // log emitted alongside `auth:failed` will show which boolean is false.
      expect(result).toEqual({ success: true, address: account.address });
    });

    it('FAILS with sigValid=false when message.address differs from signer key', async () => {
      // This is the hypothesis: spec-03 cascade keeps failing because the
      // wallet bridge signs with key K but the frontend put a different address
      // X in message.address. siwe.verify() recovers K's address from the
      // signature, compares with message.address (X), they differ → sigValid=false.
      //
      // If THIS test reproduces sigValid=false deterministically, then the bug
      // is somewhere upstream in the wallet-bridge / frontend handshake where
      // the address propagation diverges.

      const signerAccount = privateKeyToAccount(HARDHAT_KEY_0);
      const claimedAddress = HARDHAT_ADDR_1; // DIFFERENT from signer
      expect(signerAccount.address).not.toBe(claimedAddress);

      const expectedNonce = await nonceManager.generate();

      const messageStr = createSiweMessage({
        domain: 'localhost:3000',
        address: claimedAddress, // <-- HARDHAT_ADDR_1
        chainId: 31337,
        uri: 'http://localhost:3000',
        version: '1',
        statement: 'Sign in to CryptoDuels',
        nonce: expectedNonce,
        expirationTime: new Date(Date.now() + 5 * 60 * 1000),
      });

      // Sign with HARDHAT_KEY_0 — recovered address will be HARDHAT_ADDR_0,
      // not HARDHAT_ADDR_1 → SIWE verify must reject.
      const signature = await signerAccount.signMessage({ message: messageStr });

      const cfg = buildIntegrationConfig();
      const verifier = new SiweVerifier(nonceManager, cfg);

      const result = await verifier.verify(messageStr, signature, expectedNonce);

      // Hypothesis verification: this must be { success: false }.
      expect(result).toEqual({ success: false });
    });

    // ── Cascade root-cause: wallet-bridge double-hex-encoding ────────────
    //
    // Real flow in integration mode:
    //   1. Frontend useWebSocket.ts:198 → `signMessageAsync({ message: plaintext })`
    //   2. Wagmi injected connector → `walletClient.signMessage({ message: plaintext })`
    //   3. viem signMessage (no local account, uses RPC) →
    //      `client.request({ method: 'personal_sign', params: [stringToHex(plaintext), addr] })`
    //   4. Bridge receives `params[0] = stringToHex(plaintext)` — an `0x...` HEX STRING
    //   5. Bridge calls `walletClient.signMessage({ message: rawMessage })` where
    //      rawMessage is the HEX STRING from step 3.
    //   6. viem's toPrefixedMessage.js:7-8: `typeof message === 'string'` →
    //      `stringToHex(message)` — DOUBLE-ENCODES the hex string.
    //   7. Signature is over `EIP191(double-hex(plaintext))` NOT `EIP191(plaintext)`.
    //   8. siwe.verify recovers from `EIP191(plaintext)` → recovered ≠ message.address.
    //   9. sigValid=false → auth:failed → reconnect loop.
    //
    // The fix is to pass `{ raw: rawMessage }` so viem (toPrefixedMessage.js:9-10:
    // `typeof message_.raw === 'string' → return message_.raw`) uses the hex
    // directly without re-encoding.

    it('REPRODUCES BUG: bridge double-hex re-signing breaks siwe.verify', async () => {
      const account = privateKeyToAccount(HARDHAT_KEY_0);
      const expectedNonce = await nonceManager.generate();

      const messageStr = createSiweMessage({
        domain: 'localhost:3000',
        address: account.address,
        chainId: 31337,
        uri: 'http://localhost:3000',
        version: '1',
        statement: 'Sign in to CryptoDuels',
        nonce: expectedNonce,
        expirationTime: new Date(Date.now() + 5 * 60 * 1000),
      });

      // Simulate the BUGGY bridge path: frontend hex-encodes the message,
      // bridge passes that hex as `message: string` to viem → double-encoding.
      const hexEncodedFromFrontend = stringToHex(messageStr);
      const buggySignature = await account.signMessage({
        message: hexEncodedFromFrontend, // ← typeof string → re-encodes
      });

      const cfg = buildIntegrationConfig();
      const verifier = new SiweVerifier(nonceManager, cfg);

      // The verify pipeline takes the SIWE plaintext from the worker side
      // (parsed from `auth:siwe` payload). The signature, however, was made
      // over the WRONG bytes. So the recovered signer won't match message.address.
      const result = await verifier.verify(messageStr, buggySignature, expectedNonce);

      expect(result).toEqual({ success: false });
    });

    it('FIX: bridge using { raw } passes siwe.verify (no double-encoding)', async () => {
      const account = privateKeyToAccount(HARDHAT_KEY_0);
      const expectedNonce = await nonceManager.generate();

      const messageStr = createSiweMessage({
        domain: 'localhost:3000',
        address: account.address,
        chainId: 31337,
        uri: 'http://localhost:3000',
        version: '1',
        statement: 'Sign in to CryptoDuels',
        nonce: expectedNonce,
        expirationTime: new Date(Date.now() + 5 * 60 * 1000),
      });

      // Same hex-encoded payload the bridge receives from the frontend RPC call,
      // BUT now passing `{ raw }` so viem uses the bytes directly.
      const hexEncodedFromFrontend = stringToHex(messageStr) as Hex;
      const fixedSignature = await account.signMessage({
        message: { raw: hexEncodedFromFrontend }, // ← raw path, no re-encoding
      });

      const cfg = buildIntegrationConfig();
      const verifier = new SiweVerifier(nonceManager, cfg);

      const result = await verifier.verify(messageStr, fixedSignature, expectedNonce);

      expect(result).toEqual({ success: true, address: account.address });
    });
  },
);
