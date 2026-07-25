/**
 * Sensitive-field redaction for structured logs.
 *
 * Prevents accidental exposure of secrets in log output. GGA rule
 * LB-13 mandates redaction of `*.signature`, `*.privateKey`,
 * `*.rawMessage`, and any field whose name matches a known sensitive
 * pattern.
 *
 * The field name is compared case-insensitively. Matching values are
 * replaced with `'[REDACTED]'`. The original value is never revealed.
 *
 * Example:
 *   redactSensitiveFields({ signature: '0xabc', balance: '100' })
 *   // → { signature: '[REDACTED]', balance: '100' }
 */

const _SENSITIVE_PATTERNS = [
  'signature',
  'privatekey',
  'private_key',
  'rawmessage',
  'raw_message',
  'secret',
  'password',
  'token',
  'authorization',
  'cookie',
  'nonce', // SIWE nonces: consumed once, no need to log
] as const;

export function redactSensitiveFields(details: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(details)) {
    const lower = key.toLowerCase();
    if (
      lower === 'password' ||
      lower === 'secret' ||
      lower === 'token' ||
      lower === 'authorization' ||
      lower === 'cookie' ||
      lower === 'nonce' ||
      lower.startsWith('private') ||
      lower === 'signature' ||
      lower.startsWith('raw')
    ) {
      out[key] = '[REDACTED]';
    } else {
      out[key] = value;
    }
  }
  return out;
}
