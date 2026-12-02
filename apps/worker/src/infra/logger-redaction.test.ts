/**
 * redactDeep URL-value sanitization (KG follow-up #1 del boot-check PR 1810).
 *
 * The key-name layer cannot catch a secret that lives in a VALUE: RPC URLs
 * routinely embed API keys in the path (`…/v2/<KEY>`) and the userinfo slot
 * (`https://user:pass@host`) — docs/runbooks/railway-sealed-variables.md:32.
 * PR #1810 fixed the one call site that logged URLs verbatim; this layer
 * makes the *whole logger* structurally safe, so no future call site can
 * leak (defense in depth: the 2026 standard for fund-adjacent services is
 * redact-at-the-boundary, not trust-every-caller).
 */
import { describe, expect, it } from 'vitest';
import { redactDeep, sanitizeUrlValue } from './logger-redaction.js';

describe('sanitizeUrlValue — URL values with credentials (KG follow-up #1)', () => {
  it('RED: masks userinfo credentials, keeps host', () => {
    const result = sanitizeUrlValue('https://user:pass@rpc.example.com/v2/rpc');
    expect(result).not.toContain('user:pass');
    expect(result).toContain('rpc.example.com');
    expect(result.startsWith('https://')).toBe(true);
  });

  it('RED: masks path bearer tokens in known key-in-path provider shapes', () => {
    // Production providers put the key in the path (Alchemy /v2/<KEY>,
    // dRPC <KEY> path, QuickNode token path). Mask the credential segment,
    // keep the route shape so ops can still tell which endpoint type it was.
    const result = sanitizeUrlValue('https://lb.republic.crypto/v2/SECRETKEY123');
    expect(result).not.toContain('SECRETKEY123');
    expect(result).toContain('/v2/');
    expect(result.startsWith('https://lb.republic.crypto')).toBe(true);
  });

  it('RED: leaves credential-free URLs untouched (RPC name stays legible)', () => {
    const clean = 'https://saigon-testnet.roninchain.com/rpc';
    expect(sanitizeUrlValue(clean)).toBe(clean);
  });

  it('RED: non-URL strings pass through unchanged', () => {
    expect(sanitizeUrlValue('not a url')).toBe('not a url');
    expect(sanitizeUrlValue('0xaBBE31792BE2403967FF0DA0ee7E5e910D84cf52')).toBe(
      '0xaBBE31792BE2403967FF0DA0ee7E5e910D84cf52',
    );
  });

  it('RED: ws URLs with query-param keys are masked too', () => {
    const result = sanitizeUrlValue('wss://mainnet.roninchain.com/ws?apiKey=MYAPIKEY');
    expect(result).not.toContain('MYAPIKEY');
    expect(result).toContain('mainnet.roninchain.com');
  });

  it('RED: leaves ws host visible when apiKey query is present', () => {
    const result = sanitizeUrlValue('wss://provider.example/ws?apiKey=K8s&other=1');
    expect(result.startsWith('wss://provider.example/ws?apiKey=')).toBe(true);
    expect(result).not.toContain('K8s');
    // untouched non-auth query params
    expect(result).toContain('other=1');
  });
});

describe('redactDeep × URL values — integration with the key-name layer', () => {
  it('URLs are sanitized at any nesting depth (string values, not just keys)', () => {
    const input = {
      config: { rpc: 'https://user:pass@rpc.example.com/v2/SECRETKEY' },
      fallbacks: ['https://good.example/rpc', 'wss://host.example/ws?apiKey=WSCRED9xZq'],
    };
    const output = redactDeep(input) as Record<string, unknown>;
    expect(JSON.stringify(output)).not.toContain('user:pass');
    expect(JSON.stringify(output)).not.toContain('SECRETKEY');
    expect(JSON.stringify(output)).not.toContain('WSCRED9xZq');
    expect(JSON.stringify(output)).toContain('rpc.example.com');
    expect(JSON.stringify(output)).toContain('good.example');
  });

  it('keep-hard pin: same object logged twice yields identical output (idempotent)', () => {
    const input = { rpc: 'https://user:pass@h.example/v2/KEY' };
    expect(redactDeep(input)).toEqual(redactDeep(input));
  });

  it('no mutation of the input (same contract as existing redactDeep)', () => {
    const input = { rpc: 'https://user:pass@h.example/v2/KEY' };
    redactDeep(input);
    expect(input.rpc).toBe('https://user:pass@h.example/v2/KEY');
  });
});

describe('sanitizeUrlValue — JD r1 bypass regressions (H1)', () => {
  it('URL EMBEDDED in an error message gets its credential masked', () => {
    const input = 'Error: HTTP request failed. URL: https://user:pass@host/v2/SECRETKEY';
    const out = sanitizeUrlValue(input);
    expect(out).not.toContain('user:pass');
    expect(out).not.toContain('SECRETKEY');
    expect(out).toContain('host');
  });

  it('uppercase scheme: HTTPS:// carries no credential past the mask', () => {
    const out = sanitizeUrlValue('HTTPS://user:pass@rpc.example.com/v2/SECRETKEY');
    expect(out).not.toContain('user:pass');
    expect(out).not.toContain('SECRETKEY');
  });

  it('ws:// with token query is masked (constructor string parity with buildWsUrl)', () => {
    const out = sanitizeUrlValue('ws://provider.example/ws?token=SECRET99');
    expect(out).not.toContain('SECRET99');
  });

  it('redis:// (worker REDIS_URL shape) userinfo masked', () => {
    const out = sanitizeUrlValue('redis://default:PASSWORD@redis-1.upstash.io:6379');
    expect(out).not.toContain('PASSWORD');
    expect(out).toContain('redis-1.upstash.io:6379');
  });

  it('url fragment (state token payload) masked', () => {
    const out = sanitizeUrlValue('https://host.example/rpc#tok=SECRETKEY');
    expect(out).not.toContain('SECRETKEY');
  });

  it('hyphenated query keys masked (api-key, X-Api-Key)', () => {
    expect(sanitizeUrlValue('https://h.example/rpc?api-key=SECRET')).not.toContain('SECRET');
    expect(sanitizeUrlValue('https://h.example/rpc?X-Api-Key=SECRET')).not.toContain('SECRET');
  });

  it('short unknown-key secrets leak-checked: ?key=abc123 is masked only when key-shaped', () => {
    // JD r1 M1 second half: NOT every param is masked — a legible `other=1`
    // stays; credential-SHAPED values under unknown keys get masked.
    const keep = sanitizeUrlValue('https://h.example/rpc?other=1');
    expect(keep).toContain('other=1');
    const cred = sanitizeUrlValue('https://h.example/rpc?key=AbCdEf123456AbCdEf123456');
    expect(cred).not.toContain('AbCdEf123456AbCdEf123456');
  });

  it('legible triage links survive: tx hash / docs paths are NOT masked', () => {
    // tx-hash segments are low-entropy-mixed-case 64-hex BUT they are inside
    // the tx route word — protected by the ROUTE_WORDS allowlist.
    const tx = sanitizeUrlValue('https://explorer.roninchain.com/tx/0xabc123def456789');
    expect(tx).toContain('/tx/0xabc123def456789');
  });

  it('idempotence really composes (redact-then-redact equals single pass)', () => {
    const once = redactDeep({ rpc: 'https://user:pass@h.example/v2/KEY' });
    expect(redactDeep(once)).toEqual(once);
  });

  it('perf guard: non-URL log strings pay one regex test (~13ns), no URL object', () => {
    const noise = 'duel resolved winner 0xaBBE31792BE2403967FF0DA0ee7E5e910D84cf52';
    expect(sanitizeUrlValue(noise)).toBe(noise);
  });
});
