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
 *   - real `siwe` package (no mock) — same SiweMessage + .verify() as production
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

import { SiweMessage } from 'siwe';
import { privateKeyToAccount } from 'viem/accounts';
import { describe, expect, it } from 'vitest';
import type { Config } from '../config.js';
import { NonceManager } from './nonce.js';
import { OriginValidator } from './origin-validator.js';
import { SiweVerifier } from './siwe.js';

// Hardhat default account #0 — well-known dev key, NOT a real secret.
const HARDHAT_KEY_0 =
  '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80' as const;
const HARDHAT_ADDR_0 = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266' as const;
// Hardhat account #1 — used to reproduce the address-mismatch scenario.
const HARDHAT_KEY_1 =
  '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d' as const;
const HARDHAT_ADDR_1 = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8' as const;

// Build a Config object exactly like the worker would load in integration mode
// (mirrors .env.integration values written by prepare-stack.ts).
function buildIntegrationConfig(): Config {
  return {
    siweDomains: OriginValidator.fromEnv('localhost:3000'),
    allowedOrigins: OriginValidator.fromEnv(
      'https://cryptoduels.gg,https://www.cryptoduels.gg,https://*.vercel.app,http://localhost:3000',
    ),
    chainId: 31337,
    nodeEnv: 'test',
    siweVerboseAuthLog: true,
  } as unknown as Config;
}

describe('SiweVerifier — real-integration scenario (engram #1707)', () => {
  it('verifies a SIWE message signed with viem under integration-mode params', async () => {
    const account = privateKeyToAccount(HARDHAT_KEY_0);
    expect(account.address.toLowerCase()).toBe(HARDHAT_ADDR_0.toLowerCase());

    const nonceManager = new NonceManager();
    const expectedNonce = nonceManager.generate();

    const siwe = new SiweMessage({
      domain: 'localhost:3000',
      address: account.address,
      chainId: 31337,
      uri: 'http://localhost:3000',
      version: '1',
      statement: 'Sign in to CryptoDuels',
      nonce: expectedNonce,
      expirationTime: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    });

    const messageStr = siwe.prepareMessage();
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

    const nonceManager = new NonceManager();
    const expectedNonce = nonceManager.generate();

    const siwe = new SiweMessage({
      domain: 'localhost:3000',
      address: claimedAddress, // <-- HARDHAT_ADDR_1
      chainId: 31337,
      uri: 'http://localhost:3000',
      version: '1',
      statement: 'Sign in to CryptoDuels',
      nonce: expectedNonce,
      expirationTime: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    });

    const messageStr = siwe.prepareMessage();
    // Sign with HARDHAT_KEY_0 — recovered address will be HARDHAT_ADDR_0,
    // not HARDHAT_ADDR_1 → SIWE verify must reject.
    const signature = await signerAccount.signMessage({ message: messageStr });

    const cfg = buildIntegrationConfig();
    const verifier = new SiweVerifier(nonceManager, cfg);

    const result = await verifier.verify(messageStr, signature, expectedNonce);

    // Hypothesis verification: this must be { success: false }.
    expect(result).toEqual({ success: false });
  });
});
