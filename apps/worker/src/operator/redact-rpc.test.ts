import { describe, expect, it } from 'vitest';
import { redactRpcUrl } from './redact-rpc.js';

describe('redactRpcUrl', () => {
  it('redacts apiKey value', () => {
    expect(redactRpcUrl('https://example.com/rpc?apiKey=abc123')).toBe(
      'https://example.com/rpc?apiKey=***',
    );
  });

  it('redacts api_key value', () => {
    expect(redactRpcUrl('https://example.com?api_key=secret')).toBe(
      'https://example.com?api_key=***',
    );
  });

  it('redacts apikey value', () => {
    expect(redactRpcUrl('https://example.com/apikey=12345')).toBe('https://example.com/apikey=***');
  });

  it('handles mixed case (APIKEY=, ApiKey=)', () => {
    expect(redactRpcUrl('https://x.com?APIKEY=ABC')).toBe('https://x.com?APIKEY=***');
    expect(redactRpcUrl('https://x.com?ApiKey=DEF')).toBe('https://x.com?ApiKey=***');
  });

  it('is idempotent — already redacted stays redacted', () => {
    expect(redactRpcUrl('https://x.com?apiKey=***')).toBe('https://x.com?apiKey=***');
  });

  it('returns string unchanged when no API key pattern is present', () => {
    expect(redactRpcUrl('https://example.com/rpc')).toBe('https://example.com/rpc');
  });

  it('handles apiKey at end of string', () => {
    expect(redactRpcUrl('https://example.com?apiKey=xyz')).toBe('https://example.com?apiKey=***');
  });

  it('handles apiKey followed by another query param', () => {
    expect(redactRpcUrl('https://example.com?apiKey=abc123&other=param')).toBe(
      'https://example.com?apiKey=***&other=param',
    );
  });

  it('redacts multiple occurrences', () => {
    expect(redactRpcUrl('apiKey=abc apiKey=def')).toBe('apiKey=*** apiKey=***');
  });
});
