/**
 * Zod schema validation tests — ensuring all client message types are validated correctly.
 */

import { describe, it, expect } from 'vitest';
import {
  ClientMessageSchema,
  AuthMessageSchema,
  QueueJoinSchema,
  DuelChooseSchema,
} from './schemas.js';

describe('ClientMessageSchema', () => {
  describe('auth:siwe', () => {
    it('accepts valid auth message', () => {
      const msg = {
        type: 'auth:siwe',
        payload: { message: 'SIWE message', signature: '0xabc' },
      };
      const result = ClientMessageSchema.safeParse(msg);
      expect(result.success).toBe(true);
    });

    it('rejects auth with empty message', () => {
      const msg = {
        type: 'auth:siwe',
        payload: { message: '', signature: '0xabc' },
      };
      const result = ClientMessageSchema.safeParse(msg);
      expect(result.success).toBe(false);
    });

    it('rejects auth with missing payload', () => {
      const msg = { type: 'auth:siwe' };
      const result = ClientMessageSchema.safeParse(msg);
      expect(result.success).toBe(false);
    });
  });

  describe('queue:join', () => {
    it('accepts valid queue join', () => {
      const msg = { type: 'queue:join', payload: { tier: 1 } };
      const result = ClientMessageSchema.safeParse(msg);
      expect(result.success).toBe(true);
    });

    it('accepts queue join with gameType', () => {
      const msg = { type: 'queue:join', payload: { tier: 2, gameType: 0 } };
      const result = ClientMessageSchema.safeParse(msg);
      expect(result.success).toBe(true);
    });

    it('rejects invalid tier (0)', () => {
      const msg = { type: 'queue:join', payload: { tier: 0 } };
      const result = ClientMessageSchema.safeParse(msg);
      expect(result.success).toBe(false);
    });

    it('rejects invalid tier (7)', () => {
      const msg = { type: 'queue:join', payload: { tier: 7 } };
      const result = ClientMessageSchema.safeParse(msg);
      expect(result.success).toBe(false);
    });

    it('rejects invalid gameType (5)', () => {
      const msg = { type: 'queue:join', payload: { tier: 1, gameType: 5 } };
      const result = ClientMessageSchema.safeParse(msg);
      expect(result.success).toBe(false);
    });
  });

  describe('queue:leave', () => {
    it('accepts valid queue leave', () => {
      const msg = { type: 'queue:leave' };
      const result = ClientMessageSchema.safeParse(msg);
      expect(result.success).toBe(true);
    });
  });

  describe('duel:choose', () => {
    it('accepts valid coin flip choice', () => {
      const msg = {
        type: 'duel:choose',
        requestId: 'req-123',
        payload: {
          duelId: '42',
          choice: 'CARA',
          timestamp: Date.now(),
        },
      };
      const result = ClientMessageSchema.safeParse(msg);
      expect(result.success).toBe(true);
    });

    it('rejects invalid choice', () => {
      const msg = {
        type: 'duel:choose',
        requestId: 'req-123',
        payload: {
          duelId: '42',
          choice: 'HEADS',
          timestamp: Date.now(),
        },
      };
      const result = ClientMessageSchema.safeParse(msg);
      expect(result.success).toBe(false);
    });
  });

  describe('ack', () => {
    it('accepts valid ack', () => {
      const msg = { type: 'ack', correlationId: 'abc-123' };
      const result = ClientMessageSchema.safeParse(msg);
      expect(result.success).toBe(true);
    });

    it('rejects ack with empty correlationId', () => {
      const msg = { type: 'ack', correlationId: '' };
      const result = ClientMessageSchema.safeParse(msg);
      expect(result.success).toBe(false);
    });
  });

  describe('ping', () => {
    it('accepts valid ping', () => {
      const msg = { type: 'ping' };
      const result = ClientMessageSchema.safeParse(msg);
      expect(result.success).toBe(true);
    });
  });

  describe('unknown types', () => {
    it('rejects unknown message type', () => {
      const msg = { type: 'hack_server', payload: {} };
      const result = ClientMessageSchema.safeParse(msg);
      expect(result.success).toBe(false);
    });

    it('rejects non-object message', () => {
      const result = ClientMessageSchema.safeParse('not an object');
      expect(result.success).toBe(false);
    });

    it('rejects null', () => {
      const result = ClientMessageSchema.safeParse(null);
      expect(result.success).toBe(false);
    });
  });

  describe('strips unknown keys', () => {
    it('strips extra keys from valid messages', () => {
      const msg = { type: 'ping', malicious: 'data' };
      const result = ClientMessageSchema.safeParse(msg);
      expect(result.success).toBe(true);
      if (result.success) {
        expect('malicious' in result.data).toBe(false);
      }
    });
  });
});
