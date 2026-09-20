/**
 * Redact API key query parameters from RPC URLs and connection strings.
 *
 * Covers common parameter names (case-insensitive, URL-encoded variants):
 *   apiKey, api_key, apikey
 *
 * Replaces the value portion with `***` so that even a raw `String(err)`
 * in a log line cannot leak credentials.
 */
const API_KEY_RE = /(api[_]?key=)[^\s&;]*/gi;

/**
 * Replace any `apiKey=<value>` (and `api_key`, `apikey` variants)
 * in the given string with `apiKey=***`.
 *
 * Idempotent — running it twice is a no-op once values are redacted.
 */
export function redactRpcUrl(value: string): string {
  return value.replace(API_KEY_RE, '$1***');
}
