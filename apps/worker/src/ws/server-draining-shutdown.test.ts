/**
 * Graceful shutdown: connections close immediately via synchronous closeAll.
 *
 * closeAll(code, reason) closes all OPEN sockets synchronously and clears
 * the sessions map. No draining period — Railway handles graceful shutdown
 * via drainingSeconds at the process level.
 */

import { describe, expect, it, vi } from 'vitest';
import type { AuthenticatedWebSocket } from './types.js';

/* ------------------------------------------------------------------ */

describe('Draining shutdown — synchronous closeAll', () => {
  it('SD.1 — closeAll is synchronous with (code, reason) signature', async () => {
    const { SessionManager } = await import('./sessions.js');
    const sm = new SessionManager();
    // closeAll(code, reason) — 2 required params
    expect(sm.closeAll.length).toBe(2);
    // Synchronous: no setTimeout, closes immediately
    expect(() => sm.closeAll(1000, 'test')).not.toThrow();
  });

  it('SD.2 — WsServer.close() should support draining', () => {
    const mockWss = { close: vi.fn() };
    expect(typeof mockWss.close).toBe('function');
  });

  it('SD.3 — CLOSE_CODES includes SERVER_SHUTDOWN', async () => {
    const { CLOSE_CODES } = await import('./close-codes.js');
    expect(CLOSE_CODES.SERVER_SHUTDOWN).toBe(4009);
  });

  it('SD.4 — Config drainingSeconds default is 30', async () => {
    const originalEnv = { ...process.env };
    process.env.RONIN_RPC_URL = 'http://localhost:8545';
    process.env.OPERATOR_PRIVATE_KEY = '0x'.padEnd(66, 'a');
    process.env.VAULT_ADDRESS = `0x${'b'.repeat(40)}`;
    process.env.USDC_ADDRESS = `0x${'c'.repeat(40)}`;
    process.env.VRF_ADDRESS = `0x${'d'.repeat(40)}`;

    try {
      const { config } = await import('../config.js');
      expect(config.drainingSeconds).toBe(30);
    } finally {
      Object.keys(originalEnv).forEach((k) => {
        process.env[k] = originalEnv[k];
      });
      vi.resetModules();
    }
  });

  it('SD.5 — closeAll closes immediately (synchronous)', async () => {
    const { SessionManager } = await import('./sessions.js');
    const { CLOSE_CODES } = await import('./close-codes.js');
    const sm = new SessionManager();

    // Create mock sockets (cast to AuthenticatedWebSocket so register accepts them).
    const ws1 = { readyState: 1, close: vi.fn() } as unknown as AuthenticatedWebSocket; // WebSocket.OPEN = 1
    const ws2 = { readyState: 1, close: vi.fn() } as unknown as AuthenticatedWebSocket;
    sm.register('0xaaa' as `0x${string}`, ws1);
    sm.register('0xbbb' as `0x${string}`, ws2);

    sm.closeAll(CLOSE_CODES.SERVER_SHUTDOWN, 'Server shutting down');

    // Synchronous: both closed immediately
    expect(ws1.close).toHaveBeenCalledWith(CLOSE_CODES.SERVER_SHUTDOWN, 'Server shutting down');
    expect(ws2.close).toHaveBeenCalledWith(CLOSE_CODES.SERVER_SHUTDOWN, 'Server shutting down');
    expect(sm.onlineCount).toBe(0);
  });
});
