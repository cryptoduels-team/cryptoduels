import { describe, expect, it } from 'vitest';
import { STATIC_HEADERS, type SecurityHeaders } from './security-headers.js';

type SecurityHeadersWithXssProtection = SecurityHeaders & { 'X-XSS-Protection'?: string };

describe('SecurityHeaders — XSS protection header', () => {
  it('SH.1 — STATIC_HEADERS deshabilita el XSS auditor legacy con valor "0"', () => {
    const headers = STATIC_HEADERS as SecurityHeadersWithXssProtection;
    expect(headers['X-XSS-Protection']).toBe('0');
  });
});

describe('SecurityHeaders — regression (existing headers unchanged)', () => {
  it('SH.2 — conserva los 8 headers originales con sus valores', () => {
    expect.soft(STATIC_HEADERS['Strict-Transport-Security']).toBe('max-age=63072000; includeSubDomains; preload');
    expect.soft(STATIC_HEADERS['X-Content-Type-Options']).toBe('nosniff');
    expect.soft(STATIC_HEADERS['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
    expect.soft(STATIC_HEADERS['X-Frame-Options']).toBe('DENY');
    expect.soft(STATIC_HEADERS['Permissions-Policy']).toBe('camera=(), microphone=(), payment=(), geolocation=(), usb=()');
    expect.soft(STATIC_HEADERS['Cross-Origin-Opener-Policy']).toBe('same-origin');
    expect.soft(STATIC_HEADERS['Cross-Origin-Resource-Policy']).toBe('same-origin');
    expect.soft(STATIC_HEADERS['Cross-Origin-Embedder-Policy']).toBe('credentialless');
  });
});