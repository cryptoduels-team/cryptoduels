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
