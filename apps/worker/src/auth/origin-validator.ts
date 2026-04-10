/**
 * Enterprise-grade origin/domain validator supporting exact matches and suffix patterns.
 *
 * Entries in the allowlist:
 * - Exact: "https://cryptoduels.gg" or "cryptoduels.gg"
 * - Suffix (bare): "*.cryptoduels-teams-projects.vercel.app" — matches any subdomain
 * - Suffix (URL): "https://*.cryptoduels-teams-projects.vercel.app" — same, with scheme
 *
 * Security invariants:
 * - Patterns MUST use "*." for wildcard subdomains (no arbitrary wildcards like "*foo*")
 * - Suffix matching uses proper domain boundary checking (no partial domain matches)
 * - Empty/whitespace entries are silently discarded
 * - All comparisons are case-insensitive
 */

import { logger } from '../logger.js';

/** A validated pattern entry — either an exact match or a suffix wildcard. */
interface PatternEntry {
  readonly type: 'exact' | 'suffix';
  /** Lowercased value. For suffix entries, this is the part after "*" (e.g., ".example.com"). */
  readonly value: string;
}

/**
 * Extract a suffix pattern from a URL-like wildcard entry.
 * E.g., "https://*.example.com" → ".example.com"
 * Returns null if the pattern is invalid.
 */
function extractUrlWildcardSuffix(entry: string): string | null {
  // Match scheme://*, then check if the hostname part starts with *.
  const match = entry.match(/^https?:\/\/\*\.([\w.-]+)$/i);
  if (!match) return null;
  return `.${match[1].toLowerCase()}`;
}

export class OriginValidator {
  private readonly patterns: readonly PatternEntry[];

  constructor(entries: readonly string[]) {
    const parsed: PatternEntry[] = [];

    for (const raw of entries) {
      const trimmed = raw.trim();
      if (!trimmed) continue;

      if (trimmed.startsWith('*.')) {
        // Bare suffix pattern (e.g., "*.vercel.app")
        const suffix = trimmed.slice(1).toLowerCase();
        if (suffix.length < 2) {
          logger.warn('origin-validator:invalid_pattern', { pattern: trimmed });
          continue;
        }
        parsed.push({ type: 'suffix', value: suffix });
      } else if (trimmed.includes('*')) {
        // Could be a URL-style wildcard (e.g., "https://*.vercel.app")
        const suffix = extractUrlWildcardSuffix(trimmed);
        if (suffix) {
          parsed.push({ type: 'suffix', value: suffix });
        } else {
          // Arbitrary wildcards are not allowed — reject with a warning
          logger.warn('origin-validator:invalid_wildcard', { pattern: trimmed });
        }
      } else {
        parsed.push({ type: 'exact', value: trimmed.toLowerCase() });
      }
    }

    this.patterns = Object.freeze(parsed);
  }

  /**
   * Validate a full URL origin (e.g., "https://foo.vercel.app").
   *
   * Extracts the hostname from the URL and checks it against suffix patterns.
   * Also checks the full origin string against exact entries (for URLs stored as-is).
   */
  isAllowedOrigin(origin: string): boolean {
    if (!origin) return false;

    const lowerOrigin = origin.toLowerCase();

    // Extract hostname via URL parsing — safe and RFC-compliant
    let hostname: string;
    try {
      const url = new URL(lowerOrigin);
      hostname = url.hostname;
    } catch {
      // Not a valid URL — cannot match
      return false;
    }

    for (const entry of this.patterns) {
      if (entry.type === 'exact') {
        // Match against both the full origin string and the hostname
        if (lowerOrigin === entry.value || hostname === entry.value) {
          return true;
        }
      } else {
        // Suffix pattern: hostname must end with the suffix (e.g., ".vercel.app")
        // This ensures "foo.vercel.app" matches but "vercel.app" alone does not,
        // and "malicious-vercel.app" does not match either (dot boundary).
        if (hostname.endsWith(entry.value) && hostname.length > entry.value.length) {
          return true;
        }
      }
    }

    return false;
  }

  /**
   * Validate a bare hostname / domain (e.g., "foo.vercel.app").
   *
   * Used for SIWE domain validation where the value is just a hostname,
   * not a full URL.
   */
  isAllowedDomain(domain: string): boolean {
    if (!domain) return false;

    const lowerDomain = domain.toLowerCase();

    for (const entry of this.patterns) {
      if (entry.type === 'exact') {
        if (lowerDomain === entry.value) {
          return true;
        }
      } else {
        // Suffix pattern: domain must end with the suffix and be longer
        // (i.e., there must be a subdomain before the suffix)
        if (lowerDomain.endsWith(entry.value) && lowerDomain.length > entry.value.length) {
          return true;
        }
      }
    }

    return false;
  }

  /**
   * Create an OriginValidator from a comma-separated environment variable value.
   *
   * Example: "https://cryptoduels.gg,*.vercel.app,http://localhost:3000"
   */
  static fromEnv(envValue: string): OriginValidator {
    const entries = envValue
      .split(',')
      .map((e) => e.trim())
      .filter(Boolean);
    return new OriginValidator(entries);
  }
}
