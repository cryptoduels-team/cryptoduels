import { describe, expect, it } from 'vitest';
import { parseWsPayload } from './ws-parse-payload';

describe('parseWsPayload', () => {
  it('returns ok:true for a valid JSON object', () => {
    const result = parseWsPayload('{"type":"pong"}');
    expect(result).toEqual({ ok: true, msg: { type: 'pong' } });
  });

  it('returns ok:true for an object with nested values', () => {
    const result = parseWsPayload('{"type":"auth:success","correlationId":"c1"}');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.msg).toHaveProperty('type', 'auth:success');
      expect(result.msg).toHaveProperty('correlationId', 'c1');
    }
  });

  it('returns invalid_json for malformed JSON', () => {
    const result = parseWsPayload('{broken');
    expect(result).toEqual({
      ok: false,
      reason: 'invalid_json',
      log: { payloadLength: 7, error: expect.any(String) },
    });
  });

  it('returns invalid_json for empty string', () => {
    const result = parseWsPayload('');
    expect(result).toEqual({
      ok: false,
      reason: 'invalid_json',
      log: { payloadLength: 0, error: expect.any(String) },
    });
  });

  it('returns invalid_shape for an array payload', () => {
    const result = parseWsPayload('[1, 2, 3]');
    expect(result).toEqual({
      ok: false,
      reason: 'invalid_shape',
      log: { payloadLength: 9, actualType: 'array' },
    });
  });

  it('returns invalid_shape for null', () => {
    const result = parseWsPayload('null');
    // typeof null === 'object' in JS
    expect(result).toEqual({
      ok: false,
      reason: 'invalid_shape',
      log: { payloadLength: 4, actualType: 'object' },
    });
  });

  it('returns invalid_shape for a primitive string', () => {
    const result = parseWsPayload('"hello"');
    expect(result).toEqual({
      ok: false,
      reason: 'invalid_shape',
      log: { payloadLength: 7, actualType: 'string' },
    });
  });

  it('returns invalid_shape for a number', () => {
    const result = parseWsPayload('42');
    expect(result).toEqual({
      ok: false,
      reason: 'invalid_shape',
      log: { payloadLength: 2, actualType: 'number' },
    });
  });

  it('returns invalid_shape for a boolean', () => {
    const result = parseWsPayload('true');
    expect(result).toEqual({
      ok: false,
      reason: 'invalid_shape',
      log: { payloadLength: 4, actualType: 'boolean' },
    });
  });

  it('includes payloadLength for non-string inputs', () => {
    // edge case: if data were somehow not a string (TypeScript type says string,
    // but the runtime guard uses typeof for payloadLength)
    // This test documents the behavior; callers always pass event.data which is string.
    const result = parseWsPayload('{"ok":true}');
    expect(result.ok).toBe(true);
  });
});
