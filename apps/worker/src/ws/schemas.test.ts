/**
 * Zod schema validation tests — ensuring all client message types are validated correctly.
 */

import { generateUlidBranded } from '@cryptoduels/shared/lib/ulid';
import { describe, expect, it } from 'vitest';
import { ClientMessageSchema, QueueJoinSchema } from './schemas.js';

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

    it('accepts queue join with skill gameType (CHESS=3)', () => {
      const msg = { type: 'queue:join', payload: { tier: 2, gameType: 3 } };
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

    it('rejects invalid gameType (0, 1, 2, 5 — instant games)', () => {
      for (const invalid of [0, 1, 2, 5]) {
        const msg = { type: 'queue:join', payload: { tier: 1, gameType: invalid } };
        const result = ClientMessageSchema.safeParse(msg);
        expect(result.success).toBe(false);
      }
    });
  });

  describe('correlationId — ULID from generateUlidBranded()', () => {
    it('accepts a real ULID produced by generateUlidBranded()', () => {
      const ulid = generateUlidBranded(1_700_000_000_000);
      const msg = { type: 'queue:join', correlationId: ulid, payload: { tier: 1 } };
      const result = QueueJoinSchema.safeParse(msg);
      expect(result.success).toBe(true);
    });

    it('accepts ULID with surrounding whitespace (trims)', () => {
      const ulid = generateUlidBranded(1_700_000_000_000);
      const msg = { type: 'queue:join', correlationId: `  ${ulid}  `, payload: { tier: 1 } };
      const result = QueueJoinSchema.safeParse(msg);
      expect(result.success).toBe(true);
    });

    it('accepts valid UUID with hyphens', () => {
      const msg = {
        type: 'queue:join',
        correlationId: '550e8400-e29b-41d4-a716-446655440000',
        payload: { tier: 1 },
      };
      expect(QueueJoinSchema.safeParse(msg).success).toBe(true);
    });

    it('accepts valid UUID without hyphens (32 hex)', () => {
      const msg = {
        type: 'queue:join',
        correlationId: '550e8400e29b41d4a716446655440000',
        payload: { tier: 1 },
      };
      expect(QueueJoinSchema.safeParse(msg).success).toBe(true);
    });

    it('rejects empty string', () => {
      const msg = { type: 'queue:join', correlationId: '', payload: { tier: 1 } };
      expect(QueueJoinSchema.safeParse(msg).success).toBe(false);
    });

    it('rejects string exceeding 64 chars', () => {
      const msg = { type: 'queue:join', correlationId: 'a'.repeat(65), payload: { tier: 1 } };
      expect(QueueJoinSchema.safeParse(msg).success).toBe(false);
    });

    it('rejects arbitrary junk strings', () => {
      const msg = { type: 'queue:join', correlationId: 'no-soy-un-id!!', payload: { tier: 1 } };
      expect(QueueJoinSchema.safeParse(msg).success).toBe(false);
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

  describe('pong:paddle_input', () => {
    it('accepts valid paddle input', () => {
      const msg = {
        type: 'pong:paddle_input',
        payload: { duelId: '1', sequenceNumber: 42, paddleY: 250 },
      };
      expect(ClientMessageSchema.safeParse(msg).success).toBe(true);
    });

    it('accepts sequenceNumber 0 (monotonic uint32 starts at 0)', () => {
      const msg = {
        type: 'pong:paddle_input',
        payload: { duelId: '1', sequenceNumber: 0, paddleY: 250 },
      };
      expect(ClientMessageSchema.safeParse(msg).success).toBe(true);
    });

    it('accepts sequenceNumber at uint32 max', () => {
      const msg = {
        type: 'pong:paddle_input',
        payload: { duelId: '1', sequenceNumber: 0xffffffff, paddleY: 250 },
      };
      expect(ClientMessageSchema.safeParse(msg).success).toBe(true);
    });

    it('rejects negative sequenceNumber', () => {
      const msg = {
        type: 'pong:paddle_input',
        payload: { duelId: '1', sequenceNumber: -1, paddleY: 250 },
      };
      expect(ClientMessageSchema.safeParse(msg).success).toBe(false);
    });

    it('rejects sequenceNumber above uint32 max', () => {
      const msg = {
        type: 'pong:paddle_input',
        payload: { duelId: '1', sequenceNumber: 0x100000000, paddleY: 250 },
      };
      expect(ClientMessageSchema.safeParse(msg).success).toBe(false);
    });

    it('rejects non-integer sequenceNumber', () => {
      const msg = {
        type: 'pong:paddle_input',
        payload: { duelId: '1', sequenceNumber: 3.14, paddleY: 250 },
      };
      expect(ClientMessageSchema.safeParse(msg).success).toBe(false);
    });

    it('rejects NaN paddleY (server cannot clamp non-finite values)', () => {
      const msg = {
        type: 'pong:paddle_input',
        payload: { duelId: '1', sequenceNumber: 1, paddleY: Number.NaN },
      };
      expect(ClientMessageSchema.safeParse(msg).success).toBe(false);
    });

    it('rejects Infinity paddleY', () => {
      const msg = {
        type: 'pong:paddle_input',
        payload: { duelId: '1', sequenceNumber: 1, paddleY: Number.POSITIVE_INFINITY },
      };
      expect(ClientMessageSchema.safeParse(msg).success).toBe(false);
    });

    it('accepts moderately out-of-field paddleY (server clamps inside legal bounds)', () => {
      // Anti-cheat surface lives in the worker interpolatePaddle clamp,
      // not in the schema. Schema permits values up to 10 000 so a real
      // client running slightly outside the field (e.g. fractional drift)
      // still passes; the worker then clamps to PADDLE_HEIGHT/2..FIELD_HEIGHT-PADDLE_HEIGHT/2.
      const msg = {
        type: 'pong:paddle_input',
        payload: { duelId: '1', sequenceNumber: 1, paddleY: 5_000 },
      };
      expect(ClientMessageSchema.safeParse(msg).success).toBe(true);
    });

    it('rejects extreme paddleY (anti-amplification cap at 10 000)', () => {
      // Without the numeric bound an attacker could spray paddleY=1e300 at
      // line rate and force the worker into formatting + logging millions
      // of clamp events per second.
      const msg = {
        type: 'pong:paddle_input',
        payload: { duelId: '1', sequenceNumber: 1, paddleY: 1e300 },
      };
      expect(ClientMessageSchema.safeParse(msg).success).toBe(false);
    });
  });

  describe('pong:resign', () => {
    it('accepts valid resign', () => {
      const msg = { type: 'pong:resign', payload: { duelId: '1' } };
      expect(ClientMessageSchema.safeParse(msg).success).toBe(true);
    });

    it('rejects resign with missing duelId', () => {
      const msg = { type: 'pong:resign', payload: {} };
      expect(ClientMessageSchema.safeParse(msg).success).toBe(false);
    });

    it('rejects resign with overlong duelId (>78 chars)', () => {
      const msg = { type: 'pong:resign', payload: { duelId: '1'.repeat(79) } };
      expect(ClientMessageSchema.safeParse(msg).success).toBe(false);
    });
  });

  describe('BigInt decimal validation', () => {
    it('accepts valid decimal duelId', () => {
      const msg = {
        type: 'duel:choose',
        requestId: 'req-1',
        payload: { duelId: '12345', choice: 'CARA', timestamp: Date.now() },
      };
      expect(ClientMessageSchema.safeParse(msg).success).toBe(true);
    });

    it('accepts large uint256 decimal string', () => {
      const msg = {
        type: 'duel:choose',
        requestId: 'req-1',
        payload: {
          duelId: '115792089237316195423570985008687907853269984665640564039457584007913129639935',
          choice: 'CARA',
          timestamp: Date.now(),
        },
      };
      expect(ClientMessageSchema.safeParse(msg).success).toBe(true);
    });

    it('rejects non-numeric duelId', () => {
      const msg = {
        type: 'duel:choose',
        requestId: 'req-1',
        payload: { duelId: 'abc', choice: 'CARA', timestamp: Date.now() },
      };
      expect(ClientMessageSchema.safeParse(msg).success).toBe(false);
    });

    it('rejects hex-prefixed duelId', () => {
      const msg = {
        type: 'duel:choose',
        requestId: 'req-1',
        payload: { duelId: '0x123', choice: 'CARA', timestamp: Date.now() },
      };
      expect(ClientMessageSchema.safeParse(msg).success).toBe(false);
    });

    it('rejects negative duelId', () => {
      const msg = {
        type: 'duel:choose',
        requestId: 'req-1',
        payload: { duelId: '-1', choice: 'CARA', timestamp: Date.now() },
      };
      expect(ClientMessageSchema.safeParse(msg).success).toBe(false);
    });

    it('rejects float duelId', () => {
      const msg = {
        type: 'duel:choose',
        requestId: 'req-1',
        payload: { duelId: '12.34', choice: 'CARA', timestamp: Date.now() },
      };
      expect(ClientMessageSchema.safeParse(msg).success).toBe(false);
    });

    it('rejects empty duelId', () => {
      const msg = {
        type: 'duel:choose',
        requestId: 'req-1',
        payload: { duelId: '', choice: 'CARA', timestamp: Date.now() },
      };
      expect(ClientMessageSchema.safeParse(msg).success).toBe(false);
    });

    it('accepts valid decimal duelId in chess:move', () => {
      const msg = {
        type: 'chess:move',
        payload: {
          duelId: '999',
          move: 'e2e4',
          fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR',
        },
      };
      expect(ClientMessageSchema.safeParse(msg).success).toBe(true);
    });

    it('rejects non-numeric duelId in chess:move', () => {
      const msg = {
        type: 'chess:move',
        payload: {
          duelId: 'not-a-number',
          move: 'e2e4',
          fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR',
        },
      };
      expect(ClientMessageSchema.safeParse(msg).success).toBe(false);
    });

    it('accepts valid decimal duelId in pong:paddle_input', () => {
      const msg = {
        type: 'pong:paddle_input',
        payload: { duelId: '42', sequenceNumber: 1, paddleY: 250 },
      };
      expect(ClientMessageSchema.safeParse(msg).success).toBe(true);
    });

    it('rejects non-numeric duelId in pong:paddle_input', () => {
      const msg = {
        type: 'pong:paddle_input',
        payload: { duelId: 'abc', sequenceNumber: 1, paddleY: 250 },
      };
      expect(ClientMessageSchema.safeParse(msg).success).toBe(false);
    });
  });

  // ─── Commit-Reveal ────────────────────────────────────────────────

  describe('commit:submit', () => {
    it('accepts valid commit:submit', () => {
      const msg = {
        type: 'commit:submit',
        payload: { duelId: '1', txHash: `0x${'ab'.repeat(32)}` },
      };
      const result = ClientMessageSchema.safeParse(msg);
      expect(result.success).toBe(true);
    });

    it('rejects commit:submit with invalid txHash', () => {
      const msg = {
        type: 'commit:submit',
        payload: { duelId: '1', txHash: 'not-a-txHash' },
      };
      expect(ClientMessageSchema.safeParse(msg).success).toBe(false);
    });

    it('rejects commit:submit with missing payload', () => {
      expect(ClientMessageSchema.safeParse({ type: 'commit:submit' }).success).toBe(false);
    });

    it('rejects commit:submit with invalid txHash (too short)', () => {
      const msg = {
        type: 'commit:submit',
        payload: { duelId: '1', txHash: '0xabc' },
      };
      expect(ClientMessageSchema.safeParse(msg).success).toBe(false);
    });
  });

  describe('reveal:submit', () => {
    it('accepts valid reveal:submit', () => {
      const msg = {
        type: 'reveal:submit',
        payload: { duelId: '42', txHash: `0x${'cd'.repeat(32)}` },
      };
      const result = ClientMessageSchema.safeParse(msg);
      expect(result.success).toBe(true);
    });

    it('rejects reveal:submit with invalid txHash', () => {
      const msg = {
        type: 'reveal:submit',
        payload: { duelId: '42', txHash: 123 },
      };
      expect(ClientMessageSchema.safeParse(msg).success).toBe(false);
    });
  });
});
