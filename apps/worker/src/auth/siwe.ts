/**
 * SIWE (Sign-In with Ethereum) verification for WebSocket auth.
 *
 * Uses the `siwe` package (v3) to parse and verify SIWE messages.
 * Validates: signature, nonce (one-time), domain, chain ID, expiration.
 *
 * Security: All auth failures return the same generic `result` (`{ success: false }`)
 * — the client cannot tell which check failed. The server log is also uniform by
 * default (`auth:failed { reason: 'verification_failed' }`) to defeat log-based
 * timing oracles. A per-check breakdown is emitted ONLY when both
 * `nodeEnv !== 'production'` AND `cfg.siweVerboseAuthLog === true` — used by
 * the integration test stack to diagnose specific gate failures (engram #1707).
 * The verbose payload exposes booleans only, never message/signature/address bytes.
 */

import { timingSafeEqual } from 'node:crypto';
import { SiweMessage } from 'siwe';
import type { Config } from '../config.js';
import { logger } from '../logger.js';
import type { NonceManager } from './nonce.js';

export interface AuthResult {
  readonly success: boolean;
  readonly address?: `0x${string}`;
}

/**
 * Constant-time string comparison to prevent timing attacks on nonce.
 */
function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export class SiweVerifier {
  constructor(
    private readonly nonceManager: NonceManager,
    private readonly cfg: Config,
  ) {}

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
    let address: `0x${string}` | undefined;

    try {
      const message = new SiweMessage(messageStr);

      // Always run all checks — no short-circuiting.
      // Consume nonce unconditionally to prevent replay attempts on the same nonce.
      const nonceMatches = safeCompare(message.nonce, expectedNonce);
      const nonceConsumed = this.nonceManager.consume(expectedNonce);
      nonceValid = nonceMatches && nonceConsumed;

      // Check message domain against the allowlist of valid SIWE domains.
      // The signature was made with the client's window.location.host, so we
      // must pass that same domain to verify() for the signature to validate.
      domainValid = this.cfg.siweDomains.isAllowedDomain(message.domain);

      // Validate URI against allowed origins to prevent cross-site SIWE replay
      uriValid = this.cfg.allowedOrigins.isAllowedOrigin(message.uri);

      // Enforce expirationTime — reject tokens that never expire
      hasExpiration = !!message.expirationTime;

      const verifyResult = await message.verify({
        signature,
        nonce: expectedNonce,
        // Pass the message's own domain — the wallet signed with this domain
        domain: message.domain,
      });
      sigValid = verifyResult.success;

      chainValid = message.chainId === this.cfg.chainId;
      address = verifyResult.data.address as `0x${string}`;
    } catch {
      // Parse or verification error — all flags remain false
    }

    // Zero-address defense in depth: a successful ECDSA recovery on a valid
    // signature can never produce 0x000...0 (would require knowing the private
    // key for zero, which does not exist). But if the upstream `siwe` library
    // ever regresses to return zero on edge cases (empty signature recovered
    // to a default), we MUST refuse the auth here. Pinned by INV-NoBypass
    // address-shape property test.
    const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

    if (
      nonceValid &&
      sigValid &&
      domainValid &&
      chainValid &&
      uriValid &&
      hasExpiration &&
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
            hasAddress: !!address,
          }
        : undefined;

    logger.warn('auth:failed', { reason: 'verification_failed', ...verboseDetails });
    return { success: false };
  }
}
