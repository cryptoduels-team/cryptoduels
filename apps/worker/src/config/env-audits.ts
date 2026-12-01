/**
 * Security startup audits (S2, S5) — the prevention checks added by
 * security-audit run-2. Split out of env-validator.ts to keep it under the
 * 400-line gate; env-validator.ts still runs them at the same module moment,
 * after `config` is built (see its module tail).
 *
 * The structured logs are the contract — no behaviour change.
 */

import { logger } from '../logger.js';
import { DEFAULT_SIWE_DOMAINS } from './env-schema.js';
import type { Config } from './env-validator.js';
import { optional } from './field-validators.js';

/**
 * Run the S2/S5 security startup audits. Called from the env-validator.ts
 * module tail, once, after `config` is built.
 */
export function runSecurityAudits(config: Config): void {
  /**
   * Security audit (S2) -- a wildcard in SIWE_DOMAINS breaks SIWE's
   * anti-phishing property: the wallet shows the exact signing domain, so
   * `*.github.io` lets a stranger's subdomain authenticate as this app
   * (audit run-1 B). Wildcards belong in ALLOWED_ORIGINS
   * ("where may the connection come from"), never in SIWE_DOMAINS ("whose
   * identity is this session bound to"). Mirrors the `bot:disabled_by_network_gate`
   * audit pattern -- the WARN is the contract, no behaviour change.
   */
  const siweDomainsRaw = optional('SIWE_DOMAINS', optional('SIWE_DOMAIN', DEFAULT_SIWE_DOMAINS));
  const wildcardEntries = siweDomainsRaw
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.includes('*'));
  if (wildcardEntries.length > 0) {
    logger.warn('siwe:domains_wildcard', {
      entries: wildcardEntries,
      risk: 'free-hosting phishing path: any provider subdomain can authenticate as this app',
      hint: 'Use exact domains only in SIWE_DOMAINS. Wildcards belong in ALLOWED_ORIGINS, never in SIWE_DOMAINS.',
    });
  }

  /**
   * Operational warning (S5) -- INTERNAL_RATE_LIMIT_SECRET unset in production
   * leaves the distributed rate-limit gateway inert: web limiters then run
   * per-instance in-memory only, so per-client limits scale with the instance
   * count. Outside production the state is expected, so it logs at debug.
   * Mirrors the `config:siwe_verbose_in_prod_ignored` pattern.
   */
  if (config.internalRateLimitSecret === '') {
    if (config.nodeEnv === 'production') {
      logger.warn('config:rate_limit_gateway_inert', {
        reason: 'INTERNAL_RATE_LIMIT_SECRET unset in production',
        impact: 'web limiters per-instance in-memory only; limits scale with instance count',
        hint: 'Set INTERNAL_RATE_LIMIT_SECRET before scaling web instances.',
      });
    } else {
      logger.debug('config:rate_limit_gateway_inert', {
        reason: 'INTERNAL_RATE_LIMIT_SECRET unset; gateway inert (expected outside production)',
      });
    }
  }
}

/**
 * Run the operational startup audits (bot network gate, proxy CIDR checks,
 * SIWE verbose, TESTNET_VRF_ADDRESS footgun). Moved from env-validator.ts
 * to keep it under the 400-line gate; same module moment, no behaviour change.
 * The structured logs are the contract.
 */
export function runOperationalAudits(config: Config): void {
  /**
   * Startup audit -- if BOT_ENABLED=true reached a non-allowlisted network (mainnet
   * 2020, or any chain outside the testnet allowlist), the gate overrides it to
   * false to protect real funds and real players. Emit a prominent structured warn
   * so operators see the misconfiguration in boot logs. `chainId` is a discrete
   * field so the offending network is always identifiable, whatever it is.
   */
  if (optional('BOT_ENABLED', 'false') === 'true' && !config.botEnabled) {
    logger.warn('bot:disabled_by_network_gate', {
      action: 'bot:disabled_by_network_gate',
      chainId: config.chainId,
      reason: 'bot is testnet-QA-only',
    });
  }

  /**
   * Operational warning -- TRUST_PROXY=true without any CIDR in TRUSTED_PROXY_CIDRS
   * is a misconfiguration: the helper safely falls back to `socket.remoteAddress`
   * but the operator clearly intended to trust XFF. Logging this at startup
   * surfaces the gap before traffic arrives, mirroring the `bot:disabled_by_network_gate`
   * audit pattern above. No behaviour change -- the WARN is the contract.
   */
  if (config.trustProxy && config.trustedProxyCidrs.length === 0) {
    logger.warn('ws:trust_proxy_no_cidrs_configured', {
      hint: 'Set TRUSTED_PROXY_CIDRS=<csv> (e.g. 10.0.0.0/8,127.0.0.1/32) or unset TRUST_PROXY.',
    });
  }

  /**
   * Operator footgun -- `0.0.0.0/0` or `::/0` in the trusted-proxy allowlist trusts
   * every IP on the public internet, which means any attacker can pick the
   * rate-limit key by forging X-Forwarded-For. Loud startup WARN so misconfig is
   * visible before traffic arrives. The helper itself does not block these
   * entries (they may be intentional for closed test networks), but in
   * production the operator needs to know.
   */
  {
    const zeroCidrs = config.trustedProxyCidrs.filter((c) => c === '0.0.0.0/0' || c === '::/0');
    if (zeroCidrs.length > 0) {
      logger.warn('ws:trust_proxy_zero_cidr', {
        cidrs: zeroCidrs,
        hint: 'TRUSTED_PROXY_CIDRS includes 0.0.0.0/0 or ::/0 -- every IP on the internet is treated as a trusted proxy, allowing XFF spoofing. Restrict to your real proxy ranges.',
      });
    }
  }

  /**
   * Operational warning -- if `SIWE_VERBOSE_AUTH_LOG=true` reaches production
   * somehow (env injection, misconfig, accidental copy of `.env.integration`),
   * the `SiweVerifier` already refuses to emit verbose details because of its
   * `nodeEnv !== 'production'` guard. This audit log makes that refusal visible
   * at startup so operators see the misconfig in the boot logs and can fix the
   * upstream env before a real incident. Cheap defense-in-depth, no behaviour change
   * (defaults to false, so the production happy path is silent).
   */
  if (config.nodeEnv === 'production' && config.siweVerboseAuthLog) {
    logger.warn('config:siwe_verbose_in_prod_ignored', {
      reason: 'flag_ignored_in_production',
    });
  }

  /**
   * Operational warning -- `TESTNET_VRF_ADDRESS` in production is a footgun: the
   * canonical Saigon coordinator has no `fulfillPending()`, so any operator who
   * copied a testnet `.env` into prod would previously leave every VRF duel stuck
   * in `pending` (no winner, no prize). The fail-closed QA flag
   * (`vrfAutoFulfillQa`, default false) already prevents the broken call,
   * but the worker should say so at startup instead of silently skipping it.
   * Mirrors the `bot:disabled_by_network_gate` and `config:siwe_verbose_in_prod_ignored`
   * audit pattern -- the WARN is the contract, no behaviour change.
   */
  if (config.testnetVrfAddress) {
    logger.warn('config:testnet_vrf_address_set', {
      action: 'config:testnet_vrf_address_set',
      reason: 'testnetVrfAddress configured',
      autoFulfill: config.vrfAutoFulfillQa,
      hint: config.vrfAutoFulfillQa
        ? 'VRF_AUTO_FULFILL_QA=true and a non-canonical coordinator -- fulfillPending() will run after createDuel.'
        : 'auto-fulfil is off: either VRF_AUTO_FULFILL_QA is not true, or TESTNET_VRF_ADDRESS is a canonical Ronin coordinator that has no fulfillPending(). On-chain async VRF resolves duels.',
    });
  }
}
