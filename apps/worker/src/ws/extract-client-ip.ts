/**
 * Resolve the real client IP from an incoming WebSocket upgrade request.
 *
 * @security This is the DoS-protection layer for `MAX_CONNECTIONS_PER_IP`.
 * Behind a reverse proxy (Railway, Cloudflare, AWS, GCP), `socket.remoteAddress`
 * returns the proxy IP, NOT the real client — making the per-IP cap ineffective.
 * This helper parses `X-Forwarded-For` ONLY when `socket.remoteAddress` is in
 * the operator-configured trusted-proxy allowlist (CIDR ranges). Untrusted XFF
 * is ignored — attackers cannot spoof their client IP by forging the header.
 *
 * @security XFF parsing is hardened:
 *   - Max 1024 bytes of header content (cap walk-cost).
 *   - Max 20 hops walked (cap proxy-chain depth).
 *   - IPv4-mapped IPv6 addresses (`::ffff:1.2.3.4`) are normalized to v4.
 *   - Invalid tokens are skipped, not failed.
 *
 * @security Defensive defaults:
 *   - `trustProxy=false` (default) → always `socket.remoteAddress`, XFF ignored.
 *   - `trustProxy=true` + no CIDRs → falls back to `socket.remoteAddress`
 *     (the operator turned on the flag without configuring the allowlist —
 *     trusting XFF from anyone would be worse than the current bug).
 */

import type { IncomingMessage } from 'node:http';
import { BlockList, isIP } from 'node:net';

export interface ExtractClientIpConfig {
  readonly trustProxy: boolean;
  readonly trustedProxyCidrs: readonly string[];
}

const UNKNOWN_IP = 'unknown';
const MAX_XFF_BYTES = 1024;
const MAX_XFF_HOPS = 20;
const IPV4_MAPPED_PREFIX = '::ffff:';

/**
 * Strip the IPv4-mapped IPv6 prefix (`::ffff:1.2.3.4` → `1.2.3.4`). Node's
 * `net.BlockList.check()` requires the family argument to match the address
 * family, so we normalize at the boundary instead of dual-dispatching every
 * check.
 */
function normalizeIp(ip: string): string {
  if (ip.startsWith(IPV4_MAPPED_PREFIX)) {
    const tail = ip.slice(IPV4_MAPPED_PREFIX.length);
    // Only strip when the tail is a valid IPv4 literal — otherwise leave the
    // address alone so isIP() rejects it downstream.
    if (isIP(tail) === 4) return tail;
  }
  return ip;
}

/**
 * Build a `BlockList` from CIDR strings of the form `1.2.3.0/24` or `::1/128`.
 * Invalid entries are skipped silently — config-time validation logs the
 * problem; runtime stays permissive so a typo doesn't crash the upgrade path.
 */
function buildBlockList(cidrs: readonly string[]): BlockList {
  const list = new BlockList();
  for (const cidr of cidrs) {
    const slash = cidr.indexOf('/');
    if (slash <= 0) continue;
    const net = cidr.slice(0, slash);
    const prefixRaw = cidr.slice(slash + 1);
    const prefix = Number.parseInt(prefixRaw, 10);
    if (!Number.isFinite(prefix)) continue;
    const family = isIP(net);
    if (family === 0) continue;
    try {
      list.addSubnet(net, prefix, family === 4 ? 'ipv4' : 'ipv6');
    } catch {
      // Invalid prefix size for the family — skip rather than throw.
    }
  }
  return list;
}

/**
 * Module-level memoization for the trusted-proxy `BlockList`. Config is frozen
 * at startup so the array identity is stable for the life of the process —
 * the `===` check hits after the first call and avoids rebuilding on every
 * upgrade. Tests that mutate config between cases pass new array literals,
 * which transparently bust the cache.
 */
let cachedBlockList: { readonly cidrs: readonly string[]; readonly list: BlockList } | undefined;

function getOrBuildBlockList(cidrs: readonly string[]): BlockList {
  if (cachedBlockList !== undefined && cachedBlockList.cidrs === cidrs) {
    return cachedBlockList.list;
  }
  const list = buildBlockList(cidrs);
  cachedBlockList = { cidrs, list };
  return list;
}

/**
 * `BlockList.check()` requires the family argument to match the address
 * format. Wrap the dispatch so callers stay simple.
 */
function isInBlockList(list: BlockList, ip: string): boolean {
  const family = isIP(ip);
  if (family === 0) return false;
  return list.check(ip, family === 4 ? 'ipv4' : 'ipv6');
}

/**
 * Parse the X-Forwarded-For header into a bounded array of normalized IPs.
 *
 * @security Caps preserve the TAIL of the header (the proxy-appended portion).
 * In any honest proxy chain the trusted hop closest to us appends the real
 * client at the END of XFF — so `slice(-N)` keeps the trustworthy section and
 * drops attacker-controlled prefix. Using `slice(0, N)` would do the opposite
 * and let a forged head shadow the truthful tail.
 */
function parseXffHeader(headerValue: string | string[] | undefined): string[] {
  if (headerValue === undefined) return [];
  const raw = Array.isArray(headerValue) ? headerValue.join(',') : headerValue;
  if (raw.length === 0) return [];
  const capped = raw.length > MAX_XFF_BYTES ? raw.slice(-MAX_XFF_BYTES) : raw;
  const tokens = capped.split(',');
  const limited = tokens.length > MAX_XFF_HOPS ? tokens.slice(-MAX_XFF_HOPS) : tokens;
  return limited.map((token) => normalizeIp(token.trim())).filter((ip) => ip.length > 0);
}

/**
 * Resolve the real client IP for rate-limiting purposes.
 *
 * Returns `'unknown'` only when `socket.remoteAddress` itself is undefined —
 * the helper never fails open by inventing an address.
 */
export function extractClientIp(
  request: IncomingMessage,
  config: ExtractClientIpConfig,
): string {
  const remoteAddress = request.socket.remoteAddress;
  const peerIp = remoteAddress === undefined ? undefined : normalizeIp(remoteAddress);

  // Defensive default 1: trustProxy disabled → always use TCP peer.
  if (!config.trustProxy) {
    return peerIp ?? UNKNOWN_IP;
  }

  // Defensive default 2: trustProxy enabled but no allowlist → falling back to
  // the TCP peer is strictly better than trusting an attacker-controlled header.
  if (config.trustedProxyCidrs.length === 0) {
    return peerIp ?? UNKNOWN_IP;
  }

  // Without a known TCP peer we cannot decide if the upstream is trusted, so
  // refuse to read XFF and return the unknown sentinel.
  if (peerIp === undefined) {
    return UNKNOWN_IP;
  }

  const trusted = getOrBuildBlockList(config.trustedProxyCidrs);

  // The TCP peer itself must be a trusted proxy before we look at XFF —
  // otherwise the request came directly from the public internet and any XFF
  // in the headers is attacker-controlled.
  if (!isInBlockList(trusted, peerIp)) {
    return peerIp;
  }

  const hops = parseXffHeader(request.headers['x-forwarded-for']);
  if (hops.length === 0) {
    return peerIp;
  }

  // Walk right→left over the XFF chain. The rightmost hop NOT in the trusted
  // CIDR set is the real client — every hop to its right is a proxy we
  // operate (or one we explicitly trust to forward truthfully).
  for (let i = hops.length - 1; i >= 0; i -= 1) {
    const hop = hops[i];
    if (hop === undefined) continue;
    if (isIP(hop) === 0) continue;
    if (!isInBlockList(trusted, hop)) return hop;
  }

  // Entire chain is trusted infrastructure (load balancer → proxy → us).
  // Return the leftmost hop as the best-effort client identifier — the
  // furthest-upstream IP our infra observed.
  return hops[0] ?? peerIp;
}
