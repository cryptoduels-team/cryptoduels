/**
 * SIWE (Sign-In with Ethereum) verification for WebSocket auth.
 *
 * Uses viem's `parseSiweMessage` (field extraction) + `verifySiweMessage`
 * (EOA + EIP-1271 smart contract wallet verification). Handles both ECDSA
 * signatures (EOA wallets) and smart contract signatures (Waypoint, Safe,
 * ERC-6492 counterfactual wallets) automatically. Validates: signature,
 * nonce (one-time), domain, chain ID, URI, expiration.
 *
 * Security: All auth failures return the same generic `result` (`{ success: false }`)
 * — the client cannot tell which check failed. The server log is also uniform by
 * default (`auth:failed { reason: 'verification_failed' }`) to defeat log-based
 * timing oracles. A per-check breakdown is emitted ONLY when both
 * `nodeEnv !== 'production'` AND `cfg.siweVerboseAuthLog === true` — used by
 * the integration test stack to diagnose specific gate failures (engram #1707).
 * The verbose payload exposes booleans only, never message/signature/address bytes.
 *
 * Nonce-consume gate: the expected nonce is consumed ONLY once the message is
 * well-formed (all required EIP-4361 fields present). This makes explicit what
 * `new SiweMessage()` enforced implicitly by throwing on missing required
 * fields. Rationale: NOT burning the nonce on a malformed message avoids a DoS
 * vector — an attacker who guesses a pending nonce could otherwise send garbage
 * to consume it and make the victim's real signed message fail. When the message
 * IS well-formed, the nonce is consumed unconditionally (even if it does not
 * match) — that is the anti-replay contract.
 */

import { type Chain, createPublicClient, http, type PublicClient } from 'viem';
import { parseSiweMessage, verifySiweMessage } from 'viem/siwe';
import type { Config } from '../config.js';
import { logger } from '../logger.js';
import type { NonceManager } from './nonce.js';
import { safeCompare } from './safe-compare.js';

export interface AuthResult {
  readonly success: boolean;
  readonly address?: `0x${string}`;
}

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

/** Lightweight chain definitions for PublicClient creation */
const RONIN_CHAIN: Chain = {
  id: 2020,
  name: 'Ronin',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: { default: { http: ['https://ronin-mainnet.g.alchemy.com/v2/'] } },
};

const SAIGON_CHAIN: Chain = {
  id: 202601,
  name: 'Saigon Testnet',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: { default: { http: ['https://saigon-testnet.roninchain.com/rpc'] } },
};

/** Local Hardhat chain (E2E integration). Mirrors operator/clients.ts:selectChain. */
const HARDHAT_CHAIN: Chain = {
  id: 31337,
  name: 'Hardhat',
  nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: ['http://localhost:8545'] } },
};

function resolveChain(chainId: number): Chain {
  if (chainId === 202601) return SAIGON_CHAIN;
  if (chainId === 2020) return RONIN_CHAIN;
  if (chainId === 31337) return HARDHAT_CHAIN;
  throw new Error(`Unsupported chainId for SIWE: ${chainId}`);
}

export class SiweVerifier {
  private publicClient: PublicClient | undefined;

  constructor(
    private readonly nonceManager: NonceManager,
    private readonly cfg: Config,
  ) {}

  /** Lazily create a PublicClient from config.roninRpcUrl */
  private getPublicClient(): PublicClient {
    if (!this.publicClient) {
      const chain = resolveChain(this.cfg.chainId);
      this.publicClient = createPublicClient({
        chain,
        transport: http(this.cfg.roninRpcUrl, { timeout: 10_000 }),
      });
    }
    return this.publicClient;
  }

  /**
   * Verify a SIWE message + signature against the expected nonce.
   *
   * Runs ALL verification steps regardless of early failures
   * to prevent timing-based information leakage.
   */
  async verify(messageStr: string, signature: string, expectedNonce: string): Promise<AuthResult> {
    let nonceValid = false;
    let sigValid = false;
    let domainValid = false;
    let chainValid = false;
    let uriValid = false;
    let hasExpiration = false;
    let timeValid = false;
    let address: `0x${string}` | undefined;

    try {
      const fields = parseSiweMessage(messageStr);

      // Required-fields gate: only treat this as a parsed SIWE message — and
      // only consume the nonce — once every EIP-4361 required field is present
      // AND conformant. `new SiweMessage()` enforced this implicitly by
      // throwing; we make it explicit. See file header for the DoS rationale.
      // `version === '1'` (not just presence): EIP-4361 fixes version 1, so a
      // message claiming another version is non-conformant → malformed → the
      // nonce is NOT burned.
      const wellFormed =
        !!fields.address &&
        !!fields.domain &&
        !!fields.uri &&
        fields.version === '1' &&
        // Stryker disable next-line ConditionalExpression: equivalent — dropping this guard makes safeCompare throw on the absent nonce; the outer catch yields the identical observable (nonce unconsumed, uniform failure)
        fields.nonce !== undefined &&
        fields.chainId !== undefined &&
        !!fields.issuedAt;

      if (wellFormed) {
        // Always run all checks — no short-circuiting.
        // Consume nonce unconditionally to prevent replay attempts on the same nonce.
        const nonceMatches = safeCompare(fields.nonce as string, expectedNonce);
        const nonceConsumed = await this.nonceManager.consume(expectedNonce);
        nonceValid = nonceMatches && nonceConsumed !== null;

        // Check message domain against the allowlist of valid SIWE domains.
        domainValid = this.cfg.siweDomains.isAllowedDomain(fields.domain as string);

        // Validate URI against allowed origins to prevent cross-site SIWE replay.
        uriValid = this.cfg.allowedOrigins.isAllowedOrigin(fields.uri as string);

        // Enforce expirationTime — reject tokens that never expire.
        hasExpiration = !!fields.expirationTime;

        // Enforce the temporal window the client signed: reject already-expired
        // messages and messages whose `notBefore` is still in the future. The
        // prior `siwe.verify()` validated this internally; viem's `verifyMessage`
        // only recovers the signature, so we replicate the time checks here to
        // preserve parity (cross-model review finding).
        const now = Date.now();
        timeValid =
          !!fields.expirationTime &&
          fields.expirationTime.getTime() > now &&
          (!fields.notBefore || fields.notBefore.getTime() <= now);

        chainValid = fields.chainId === this.cfg.chainId;

        // Signature gate (EOA + EIP-1271). verifySiweMessage auto-detects
        // whether the signer is an EOA (ECDSA) or a smart contract wallet
        // (ERC-1271). It calls eth_chainId + eth_call for contract wallets.
        // The address is trusted ONLY if the signature verifies against the
        // address CLAIMED in the message.
        const claimedAddress = fields.address as `0x${string}`;
        sigValid = await verifySiweMessage(this.getPublicClient(), {
          message: messageStr,
          signature: signature as `0x${string}`,
        });
        // Stryker disable next-line ConditionalExpression: equivalent — address is only consumed by the final gate, which already requires sigValid; assigning it unconditionally cannot change the outcome
        if (sigValid) {
          address = claimedAddress;
        }
      }
    } catch {
      // Parse or verification error — all flags remain false
    }

    // Zero-address defense in depth: a successful ECDSA recovery on a valid
    // signature can never produce 0x000...0 (would require knowing the private
    // key for zero, which does not exist). But if the upstream verifier ever
    // regresses to return zero on edge cases, we MUST refuse the auth here.
    // Pinned by INV-NoBypass address-shape property test.
    if (
      nonceValid &&
      sigValid &&
      domainValid &&
      chainValid &&
      uriValid &&
      hasExpiration &&
      timeValid &&
      address &&
      address.toLowerCase() !== ZERO_ADDRESS
    ) {
      logger.info('auth:success', { address });
      return { success: true, address };
    }

    // Uniform failure for the CLIENT — `result` shape is invariant.
    // Defense-in-depth log gating: per-check breakdown ONLY when both
    // `nodeEnv !== 'production'` AND `siweVerboseAuthLog === true`. Production
    // always logs the uniform shape to defeat timing/log oracles. Verbose
    // payload exposes booleans only — never message/signature/address values
    // (engram #1707).
    const verboseDetails =
      this.cfg.nodeEnv !== 'production' && this.cfg.siweVerboseAuthLog
        ? {
            nonceValid,
            sigValid,
            domainValid,
            chainValid,
            uriValid,
            hasExpiration,
            timeValid,
            hasAddress: !!address,
          }
        : undefined;

    logger.warn('auth:failed', { reason: 'verification_failed', ...verboseDetails });
    return { success: false };
  }
}
