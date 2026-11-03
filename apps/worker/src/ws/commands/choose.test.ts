/**
 * Tests for duel:choose command handler.
 *
 * Verifies that the cosmetic choice is logged with structured data.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock('../send-messages.js', () => ({
  sendError: vi.fn(),
  sendMessage: vi.fn(),
}));

import { logger } from '../../logger.js';
import { sendError } from '../send-messages.js';
import type { AuthenticatedWebSocket } from '../types.js';
import { handleChoose } from './choose.js';

function makeWs(overrides: Partial<AuthenticatedWebSocket> = {}): AuthenticatedWebSocket {
  return {
    address: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    authenticated: true,
    ...overrides,
  } as AuthenticatedWebSocket;
}

describe('handleChoose', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calls logger.info with correct structured args', () => {
    const ws = makeWs({ address: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' });
    const payload = { duelId: 'duel-123', choice: 'CARA' };

    handleChoose(ws, payload);

    expect(logger.info).toHaveBeenCalledOnce();
    expect(logger.info).toHaveBeenCalledWith('duel:choose', {
      address: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      duelId: 'duel-123',
      choice: 'CARA',
    });
    expect(logger.warn).not.toHaveBeenCalled();
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('logs choice with minimal payload', () => {
    const ws = makeWs({ address: '0xaaa' } as Partial<AuthenticatedWebSocket>);
    const payload = { duelId: '', choice: '' };

    handleChoose(ws, payload);

    expect(logger.info).toHaveBeenCalledOnce();
    expect(logger.info).toHaveBeenCalledWith('duel:choose', {
      address: '0xaaa',
      duelId: '',
      choice: '',
    });
  });

  it('rejects duplicate requestId for same duelId', () => {
    const ws = makeWs();
    const payload1 = { duelId: 'duel-999', choice: 'CARA', requestId: 'req-1' };
    const payload2 = { duelId: 'duel-999', choice: 'CRUZ', requestId: 'req-1' };

    handleChoose(ws, payload1);
    handleChoose(ws, payload2);

    // First call should succeed
    expect(logger.info).toHaveBeenCalledWith('duel:choose', {
      address: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      duelId: 'duel-999',
      choice: 'CARA',
    });
    // Second call with same requestId should be rejected
    expect(logger.warn).toHaveBeenCalledWith('duel:choose:duplicate', {
      address: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      duelId: 'duel-999',
      requestId: 'req-1',
    });
    expect(sendError).toHaveBeenCalledWith(ws, 'DUPLICATE_REQUEST_ID');
  });

  it('allows same requestId for different duelIds', () => {
    const ws = makeWs();
    const payload1 = { duelId: 'duel-100', choice: 'CARA', requestId: 'req-2' };
    const payload2 = { duelId: 'duel-200', choice: 'CRUZ', requestId: 'req-2' };

    handleChoose(ws, payload1);
    handleChoose(ws, payload2);

    expect(logger.info).toHaveBeenCalledTimes(2);
    expect(logger.warn).not.toHaveBeenCalled();
  });
});
