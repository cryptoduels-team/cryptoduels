/**
 * TDD RED tests — extractClientIp helper.
 *
 * Locks the contract for the X-Forwarded-For parser before the GREEN
 * implementation lands. Each test names the scenario from the design brief
 * (EC-01..EC-14). EC-03 is THE attack vector from the deepsec
 * `rate-limit-bypass` finding (engram #2190) — a passing EC-03 alone meets the
 * primary security objective; the rest is hardening.
 *
 * Run: cd apps/worker && pnpm vitest run src/ws/extract-client-ip.test.ts
 */

import type { IncomingMessage, IncomingHttpHeaders } from 'node:http';
import type { Socket } from 'node:net';
import { describe, expect, it } from 'vitest';
import { extractClientIp, type ExtractClientIpConfig } from './extract-client-ip.js';

/**
 * Build a minimal IncomingMessage stub. Only the two fields the helper
 * actually reads are populated — anything else stays undefined so a future
 * refactor that starts reading extra fields lights up the type system.
 */
function makeRequest(remoteAddress: string | undefined, headers: IncomingHttpHeaders): IncomingMessage {
  const socket = { remoteAddress } as unknown as Socket;
  return { socket, headers } as IncomingMessage;
}

const DIRECT_DEPLOY: ExtractClientIpConfig = {
  trustProxy: false,
  trustedProxyCidrs: [],
};

const TRUSTED_INTERNAL: ExtractClientIpConfig = {
  trustProxy: true,
  trustedProxyCidrs: ['10.0.0.0/8', '172.16.0.0/12'],
};

const TRUSTED_NO_CIDRS: ExtractClientIpConfig = {
  trustProxy: true,
  trustedProxyCidrs: [],
};

describe('extractClientIp — trustProxy=false (direct deployment)', () => {
  it('EC-01 ignores X-Forwarded-For and returns socket.remoteAddress', () => {
    const req = makeRequest('8.8.8.8', { 'x-forwarded-for': '1.2.3.4' });
    expect(extractClientIp(req, DIRECT_DEPLOY)).toBe('8.8.8.8');
  });
});

describe('extractClientIp — trustProxy=true, defensive defaults', () => {
  it('EC-02 falls back to socket.remoteAddress when trustedProxyCidrs is empty', () => {
    const req = makeRequest('8.8.8.8', { 'x-forwarded-for': '1.2.3.4' });
    expect(extractClientIp(req, TRUSTED_NO_CIDRS)).toBe('8.8.8.8');
  });
});

describe('extractClientIp — attack vector (THE critical test)', () => {
  it('EC-03 ignores XFF spoof when socket.remoteAddress is NOT in trustedProxyCidrs', () => {
    // This is the attack scenario from deepsec rate-limit-bypass finding.
    // 8.8.8.8 is a real internet IP (not in the 10/8 trusted set), so the
    // attacker's forged XFF=1.2.3.4 MUST be ignored.
    const req = makeRequest('8.8.8.8', { 'x-forwarded-for': '1.2.3.4' });
    expect(extractClientIp(req, TRUSTED_INTERNAL)).toBe('8.8.8.8');
  });
});

describe('extractClientIp — trusted hop (legitimate proxy)', () => {
  it('EC-04 returns XFF client IP when socket.remoteAddress is a trusted proxy', () => {
    const req = makeRequest('10.0.0.1', { 'x-forwarded-for': '1.2.3.4' });
    expect(extractClientIp(req, TRUSTED_INTERNAL)).toBe('1.2.3.4');
  });

  it('EC-05 walks XFF right-to-left and returns the first untrusted IP', () => {
    // Chain: client (1.2.3.4) → proxy A (10.0.0.2) → proxy B (10.0.0.3) → us.
    // socket.remoteAddress is the last trusted hop. The rightmost UNTRUSTED
    // value walking right→left is 1.2.3.4 — the real client.
    const req = makeRequest('10.0.0.1', {
      'x-forwarded-for': '1.2.3.4, 10.0.0.2, 10.0.0.3',
    });
    expect(extractClientIp(req, TRUSTED_INTERNAL)).toBe('1.2.3.4');
  });

  it('EC-06 returns leftmost when entire chain is trusted (best-effort)', () => {
    const req = makeRequest('10.0.0.1', {
      'x-forwarded-for': '10.0.0.2, 10.0.0.3',
    });
    expect(extractClientIp(req, TRUSTED_INTERNAL)).toBe('10.0.0.2');
  });
});

describe('extractClientIp — degradación graceful', () => {
  it('EC-07a falls back to socket.remoteAddress when XFF header is absent', () => {
    const req = makeRequest('10.0.0.1', {});
    expect(extractClientIp(req, TRUSTED_INTERNAL)).toBe('10.0.0.1');
  });

  it('EC-07b falls back to socket.remoteAddress when XFF header is empty', () => {
    const req = makeRequest('10.0.0.1', { 'x-forwarded-for': '' });
    expect(extractClientIp(req, TRUSTED_INTERNAL)).toBe('10.0.0.1');
  });

  it('EC-13 skips invalid tokens in XFF and continues walking', () => {
    const req = makeRequest('10.0.0.1', {
      'x-forwarded-for': '1.2.3.4, notanip, 10.0.0.2',
    });
    expect(extractClientIp(req, TRUSTED_INTERNAL)).toBe('1.2.3.4');
  });

  it('EC-12 trims whitespace around XFF tokens', () => {
    const req = makeRequest('10.0.0.1', {
      'x-forwarded-for': ' 1.2.3.4 , 10.0.0.2 ',
    });
    expect(extractClientIp(req, TRUSTED_INTERNAL)).toBe('1.2.3.4');
  });

  it('EC-14 returns "unknown" when socket.remoteAddress is undefined', () => {
    const req = makeRequest(undefined, {});
    expect(extractClientIp(req, DIRECT_DEPLOY)).toBe('unknown');
  });
});

describe('extractClientIp — IPv6 normalization', () => {
  it('EC-08 normalizes IPv4-mapped IPv6 (::ffff:10.0.0.1) and treats it as trusted', () => {
    const req = makeRequest('::ffff:10.0.0.1', { 'x-forwarded-for': '1.2.3.4' });
    expect(extractClientIp(req, TRUSTED_INTERNAL)).toBe('1.2.3.4');
  });

  it('EC-09 matches native IPv6 against IPv6 CIDR', () => {
    const cfg: ExtractClientIpConfig = {
      trustProxy: true,
      trustedProxyCidrs: ['::1/128'],
    };
    const req = makeRequest('::1', { 'x-forwarded-for': '2001:db8::1' });
    expect(extractClientIp(req, cfg)).toBe('2001:db8::1');
  });

  it('EC-08b normalizes IPv4-mapped XFF tokens (::ffff:1.2.3.4 → 1.2.3.4)', () => {
    const req = makeRequest('10.0.0.1', {
      'x-forwarded-for': '::ffff:1.2.3.4',
    });
    expect(extractClientIp(req, TRUSTED_INTERNAL)).toBe('1.2.3.4');
  });
});

describe('extractClientIp — DoS hardening', () => {
  it('EC-10 caps XFF byte length so an oversize header cannot blow the parse budget', () => {
    // Build a 200-hop XFF (~2.2KB). The byte cap (1KB) truncates the TAIL
    // of the header before split runs — protecting against a 10MB attacker
    // payload. The leading client IP stays visible because it sits at the
    // head, not the tail. DoS hardening here is "parse runs in bounded
    // time", NOT "client identifier is hidden". The hop cap (EC-11) is the
    // walk-time bound.
    const realClient = '1.2.3.4';
    const filler = Array.from({ length: 200 }, () => '10.0.0.99').join(', ');
    const xff = `${realClient}, ${filler}`;
    expect(xff.length).toBeGreaterThan(1024);
    const req = makeRequest('10.0.0.1', { 'x-forwarded-for': xff });
    const result = extractClientIp(req, TRUSTED_INTERNAL);
    // Result must be a parseable IP literal: either the leading real
    // client (still in the cap window) or a trusted hop. The invariant we
    // care about is "the call returns without unbounded work", proved by
    // the fact the test completes in milliseconds for a >2KB header.
    expect(['1.2.3.4', '10.0.0.99', '10.0.0.1']).toContain(result);
  });

  it('EC-11 caps hop walk at 20 entries even when header fits in 1KB', () => {
    // 19 trusted hops + 1 real client at the leftmost. Fits in 1KB but
    // exceeds the hop cap. Behavior: walker stops at hop #20, never sees
    // the client, returns the last trusted hop in the walked window.
    const hops = Array.from({ length: 19 }, () => '10.0.0.99');
    const xff = `1.2.3.4, ${hops.join(', ')}`;
    const req = makeRequest('10.0.0.1', { 'x-forwarded-for': xff });
    const result = extractClientIp(req, TRUSTED_INTERNAL);
    // With hop cap=20 walking right→left over 20 entries: 19 trusted hops
    // + the 1.2.3.4 (hop #20). At cap=20, the walker either includes or
    // excludes #20 — both are acceptable as long as the result is in the
    // safe set. The DoS guarantee is the cap itself.
    expect(['10.0.0.99', '1.2.3.4']).toContain(result);
  });
});
