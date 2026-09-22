/**
 * Tests for ws-siwe-auth: performSiweAuth, performAuth, and resume token memory.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Mock viem/siwe before importing our module
vi.mock('viem/siwe', () => ({
  createSiweMessage: vi.fn(() => 'siwe-message-text'),
}));

vi.mock('@/contracts/addresses', () => ({
  CHAIN_ID: 202601,
}));

// Mock WebSocket — satisfies the WebSocket interface surface used by ws-siwe-auth.
// Cast via `as unknown as WebSocket` at the boundary to satisfy type-checking
// without pulling in full WebSocket polyfills.
class MockWebSocket {
  static OPEN = 1;
  sent: string[] = [];
  readyState = MockWebSocket.OPEN;
  send = vi.fn().mockImplementation((data: string) => {
    this.sent.push(data);
  });
  close = vi.fn();
}

// Mock window.location
const mockHost = 'app.cryptoduels.com';
const mockOrigin = 'https://app.cryptoduels.com';
Object.defineProperty(window, 'location', {
  value: { host: mockHost, origin: mockOrigin },
  writable: true,
  configurable: true,
});

// Mock signMessageAsync
const mockSignMessageAsync = vi.fn().mockResolvedValue('0xsignature');

// Import after mocks
import { clearResumeToken, performAuth, setResumeToken, takeResumeToken } from './ws-siwe-auth';

// ── Resume token memory tests ──────────────────────────────────────

describe('Resume token memory', () => {
  const ADDR_A = '0xaaaa...aaaa' as `0x${string}`;
  const ADDR_B = '0xbbbb...bbbb' as `0x${string}`;

  afterEach(() => {
    clearResumeToken();
  });

  it('SET.1: set + take returns the token', () => {
    setResumeToken(ADDR_A, 'token-abc');
    expect(takeResumeToken(ADDR_A)).toBe('token-abc');
  });

  it('SET.2: take does NOT clear the token', () => {
    setResumeToken(ADDR_A, 'token-abc');
    takeResumeToken(ADDR_A);
    expect(takeResumeToken(ADDR_A)).toBe('token-abc');
  });

  it('SET.3: per-address isolation', () => {
    setResumeToken(ADDR_A, 'token-a');
    setResumeToken(ADDR_B, 'token-b');
    expect(takeResumeToken(ADDR_A)).toBe('token-a');
    expect(takeResumeToken(ADDR_B)).toBe('token-b');
  });

  it('SET.4: clear by address', () => {
    setResumeToken(ADDR_A, 'token-a');
    setResumeToken(ADDR_B, 'token-b');
    clearResumeToken(ADDR_A);
    expect(takeResumeToken(ADDR_A)).toBeUndefined();
    expect(takeResumeToken(ADDR_B)).toBe('token-b');
  });

  it('SET.5: clear all', () => {
    setResumeToken(ADDR_A, 'token-a');
    setResumeToken(ADDR_B, 'token-b');
    clearResumeToken();
    expect(takeResumeToken(ADDR_A)).toBeUndefined();
    expect(takeResumeToken(ADDR_B)).toBeUndefined();
  });

  it('SET.6: clear on wallet disconnect (address change)', () => {
    setResumeToken(ADDR_A, 'token-a');
    clearResumeToken(); // simulates wallet disconnect
    expect(takeResumeToken(ADDR_A)).toBeUndefined();
  });

  it('SET.7: case-insensitive address keying', () => {
    const ADDR_UPPER = '0xAAAA...AAAA' as `0x${string}`;
    setResumeToken(ADDR_A, 'token-case');
    expect(takeResumeToken(ADDR_UPPER)).toBe('token-case');
    clearResumeToken(ADDR_UPPER);
    expect(takeResumeToken(ADDR_A)).toBeUndefined();
  });
});

// ── performAuth tests ──────────────────────────────────────────────

describe('performAuth', () => {
  const ADDR = '0xdef...123' as `0x${string}`;
  let ws: MockWebSocket;
  const getWs = (): WebSocket => ws as unknown as WebSocket;

  beforeEach(() => {
    ws = new MockWebSocket();
  });

  afterEach(() => {
    clearResumeToken();
  });

  it('PA.1: sends resume message when token present', async () => {
    setResumeToken(ADDR, 'resume-token-xyz');

    const result = await performAuth({
      nonce: 'test-nonce',
      address: ADDR,
      signMessageAsync: mockSignMessageAsync,
      ws: getWs(),
    });

    expect(result.ok).toBe(true);
    expect(mockSignMessageAsync).not.toHaveBeenCalled();

    const sent = JSON.parse(ws.sent[0]);
    expect(sent.type).toBe('auth:resume');
    expect(sent.payload.token).toBe('resume-token-xyz');
  });

  it('PA.2: falls back to SIWE when no token', async () => {
    const result = await performAuth({
      nonce: 'test-nonce',
      address: ADDR,
      signMessageAsync: mockSignMessageAsync,
      ws: getWs(),
    });

    expect(result.ok).toBe(true);
    expect(mockSignMessageAsync).toHaveBeenCalled();

    const sent = JSON.parse(ws.sent[0]);
    expect(sent.type).toBe('auth:siwe');
  });

  it('PA.3: lastSeq only attached to resume, not SIWE fallback', async () => {
    // No token present — falls back to SIWE
    const result = await performAuth({
      nonce: 'test-nonce',
      address: ADDR,
      signMessageAsync: mockSignMessageAsync,
      ws: getWs(),
      lastSeq: 42,
    });

    expect(result.ok).toBe(true);
    expect(mockSignMessageAsync).toHaveBeenCalled();
    // lastSeq is NOT in the SIWE message
    const sent = JSON.parse(ws.sent[0]);
    expect(sent.type).toBe('auth:siwe');
    expect(sent).not.toHaveProperty('lastSeq');
  });

  it('PA.4: resume with lastSeq', async () => {
    setResumeToken(ADDR, 'resume-token');
    const result = await performAuth({
      nonce: 'test-nonce',
      address: ADDR,
      signMessageAsync: mockSignMessageAsync,
      ws: getWs(),
      lastSeq: 7,
    });

    expect(result.ok).toBe(true);
    const sent = JSON.parse(ws.sent[0]);
    expect(sent.type).toBe('auth:resume');
    expect(sent.lastSeq).toBe(7);
  });

  it('PA.5: SIWE error returns {ok: false}', async () => {
    mockSignMessageAsync.mockRejectedValue(new Error('User rejected'));
    const result = await performAuth({
      nonce: 'test-nonce',
      address: ADDR,
      signMessageAsync: mockSignMessageAsync,
      ws: getWs(),
    });

    expect(result.ok).toBe(false);
  });
});
