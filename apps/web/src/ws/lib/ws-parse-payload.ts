/**
 * Parse and validate a WebSocket message payload.
 *
 * Returns a typed result so the caller (useWebSocket hook) can log with the
 * same diagnostic fields and avoid duplicating the shape-check logic.
 */

export type WsParsePayloadResult =
  | { ok: true; msg: Record<string, unknown> }
  | { ok: false; reason: 'invalid_json'; log: Record<string, unknown> }
  | { ok: false; reason: 'invalid_shape'; log: Record<string, unknown> };

/**
 * Parse a WebSocket string payload and validate it is a plain object.
 *
 * Returns `ok: true` with the parsed object, or `ok: false` with a reason
 * and a `log` record that can be passed directly to `wsLog` as the fields
 * argument (matching the original call-site behavior).
 */
export function parseWsPayload(data: string): WsParsePayloadResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(data);
  } catch (err) {
    return {
      ok: false,
      reason: 'invalid_json',
      log: {
        payloadLength: typeof data === 'string' ? data.length : -1,
        error: err instanceof Error ? err.message : String(err),
      },
    };
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return {
      ok: false,
      reason: 'invalid_shape',
      log: {
        payloadLength: typeof data === 'string' ? data.length : -1,
        actualType: Array.isArray(parsed) ? 'array' : typeof parsed,
      },
    };
  }

  return { ok: true, msg: parsed as Record<string, unknown> };
}
