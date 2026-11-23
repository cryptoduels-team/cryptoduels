/**
 * WS contract tests — schema-first validation at the WS boundary.
 *
 * Validates that sample messages the worker actually receives and emits
 * conform to the Zod schemas defined in @cryptoduels/shared/schemas/ws-messages.ts.
 *
 * Two-directional:
 *   (a) Client → Server: every real message type parsed by the handlers
 *       must pass the shared inbound schemas (safeParse succeeds).
 *   (b) Server → Client: every real notification the worker emits must pass
 *       the shared outbound schemas where Zod schemas exist.
 *
 * Rule: testing-patterns/pattern/contract-testing-zod
 */

import { generateUlidBranded } from '@cryptoduels/shared/lib/ulid';
import {
  CorrelationId,
  QueueHeartbeatSchema,
  QueuePositionUpdateSchema,
  AuthMessageSchema as SharedAuthSchema,
  DuelChooseSchema as SharedDuelChooseSchema,
  PingSchema as SharedPingSchema,
  QueueJoinSchema as SharedQueueJoinSchema,
  QueueLeaveSchema as SharedQueueLeaveSchema,
} from '@cryptoduels/shared/schemas/ws-messages';
import { describe, expect, it } from 'vitest';

import {
  AckSchema,
  ChessDrawAcceptSchema,
  ChessDrawOfferSchema,
  ChessMoveSchema,
  ChessResignSchema,
  ClientMessageSchema,
  PongPaddleInputSchema,
  PongResignSchema,
} from '../src/ws/schemas.js';

// Re-export shared schemas under unified names for the test body.
// These are the worker's canonical schemas (workers.ts imports the worker/
// schemas.ts which mirrors the shared ones but adds correlationId + chess/pong).
const { AuthMessageSchema, QueueJoinSchema, QueueLeaveSchema, DuelChooseSchema, PingSchema } = {
  AuthMessageSchema: SharedAuthSchema,
  QueueJoinSchema: SharedQueueJoinSchema,
  QueueLeaveSchema: SharedQueueLeaveSchema,
  DuelChooseSchema: SharedDuelChooseSchema,
  PingSchema: SharedPingSchema,
};

// ---------------------------------------------------------------------------
// (a) Client → Server — messages the worker actually parses in handlers.ts
// ---------------------------------------------------------------------------

describe('client → server — inbound messages validate against worker schemas', () => {
  describe('AuthMessageSchema', () => {
    it('auth:siwe with message + signature (no optional fields)', () => {
      const msg = {
        type: 'auth:siwe',
        payload: {
          message: 'Sign in with Ethereum',
          signature:
            '0x0011223344556677889900aabbccddeeff0011223344556677889900aabbccddeeff0011223344556677889900aabbccddeeff00112233445566778899001b',
        },
      };
      const result = AuthMessageSchema.safeParse(msg);
      expect(result.success).toBe(true);
    });

    it('auth:siwe with optional v and lastSeq', () => {
      const msg = {
        type: 'auth:siwe',
        v: 1,
        lastSeq: 42,
        payload: {
          message: 'Sign in with Ethereum',
          signature:
            '0x0011223344556677889900aabbccddeeff0011223344556677889900aabbccddeeff0011223344556677889900aabbccddeeff00112233445566778899001b',
        },
      };
      const result = AuthMessageSchema.safeParse(msg);
      expect(result.success).toBe(true);
    });
  });

  describe('QueueJoinSchema', () => {
    it('queue:join with tier only (instant pool)', () => {
      const msg = {
        type: 'queue:join',
        payload: { tier: 3 },
      };
      const result = QueueJoinSchema.safeParse(msg);
      expect(result.success).toBe(true);
    });

    it('queue:join with tier + gameType', () => {
      const msg = {
        type: 'queue:join',
        payload: { tier: 2, gameType: 3 },
      };
      const result = QueueJoinSchema.safeParse(msg);
      expect(result.success).toBe(true);
    });
  });

  describe('QueueLeaveSchema', () => {
    it('queue:leave no payload', () => {
      const msg = { type: 'queue:leave' };
      const result = QueueLeaveSchema.safeParse(msg);
      expect(result.success).toBe(true);
    });
  });

  describe('DuelChooseSchema', () => {
    it('duel:choose CARA', () => {
      const msg = {
        type: 'duel:choose',
        requestId: '01HQ3Z4R5T6V7W8X9Y0ABCDEF0', // valid ULID
        payload: {
          duelId: '12345678901234567890',
          choice: 'CARA',
          timestamp: Date.now(),
        },
      };
      const result = DuelChooseSchema.safeParse(msg);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.payload.choice).toBe('CARA');
      }
    });

    it('duel:choose CRUZ', () => {
      const msg = {
        type: 'duel:choose',
        requestId: '01HQ3Z4R5T6V7W8X9Y0CDEFGH1', // valid ULID
        payload: {
          duelId: '98765432109876543210',
          choice: 'CRUZ',
          timestamp: 1700000000000,
        },
      };
      const result = DuelChooseSchema.safeParse(msg);
      expect(result.success).toBe(true);
    });
  });

  describe('PingSchema', () => {
    it('ping basic', () => {
      const msg = { type: 'ping' };
      const result = PingSchema.safeParse(msg);
      expect(result.success).toBe(true);
    });
  });

  describe('AckSchema', () => {
    it('ack with correlationId', () => {
      const msg = {
        type: 'ack',
        correlationId: '550e8400-e29b-41d4-a716-446655440000',
      };
      const result = AckSchema.safeParse(msg);
      expect(result.success).toBe(true);
    });
  });

  describe('ChessMoveSchema', () => {
    it('chess:move UCI notation', () => {
      const msg = {
        type: 'chess:move',
        payload: {
          duelId: '12345678901234567890',
          move: 'e2e4',
          fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
        },
      };
      const result = ChessMoveSchema.safeParse(msg);
      expect(result.success).toBe(true);
    });
  });

  describe('ChessResignSchema', () => {
    it('chess:resign', () => {
      const msg = {
        type: 'chess:resign',
        payload: { duelId: '12345678901234567890' },
      };
      const result = ChessResignSchema.safeParse(msg);
      expect(result.success).toBe(true);
    });
  });

  describe('ChessDrawOfferSchema', () => {
    it('chess:draw_offer', () => {
      const msg = {
        type: 'chess:draw_offer',
        payload: { duelId: '12345678901234567890' },
      };
      const result = ChessDrawOfferSchema.safeParse(msg);
      expect(result.success).toBe(true);
    });
  });

  describe('ChessDrawAcceptSchema', () => {
    it('chess:draw_accept', () => {
      const msg = {
        type: 'chess:draw_accept',
        payload: { duelId: '12345678901234567890' },
      };
      const result = ChessDrawAcceptSchema.safeParse(msg);
      expect(result.success).toBe(true);
    });
  });

  describe('PongPaddleInputSchema', () => {
    it('pong:paddle_input within bounds', () => {
      const msg = {
        type: 'pong:paddle_input',
        payload: {
          duelId: '12345678901234567890',
          sequenceNumber: 42,
          paddleY: 250,
        },
      };
      const result = PongPaddleInputSchema.safeParse(msg);
      expect(result.success).toBe(true);
    });
  });

  describe('PongResignSchema', () => {
    it('pong:resign', () => {
      const msg = {
        type: 'pong:resign',
        payload: { duelId: '12345678901234567890' },
      };
      const result = PongResignSchema.safeParse(msg);
      expect(result.success).toBe(true);
    });
  });

  describe('ClientMessageSchema (discriminated union)', () => {
    it('parses every real message type from handlers.ts', () => {
      const sampleMessages = [
        {
          type: 'auth:siwe',
          payload: {
            message: 'sign',
            signature: '0xabcdef0123456789abcdef0123456789abcdef0123456789abcdef012345678901',
          },
        },
        { type: 'queue:join', payload: { tier: 3 } },
        { type: 'queue:leave' },
        // S5f: the consent decision must parse with its production gate shape
        // (correlationId optional ULID/UUID, no v field — apps/worker/schemas).
        { type: 'queue:bot_accepted', correlationId: '01JGXYZ0000000000000000000' },
        {
          type: 'duel:choose',
          requestId: 'r1',
          payload: { duelId: '100', choice: 'CARA', timestamp: 1 },
        },
        { type: 'ping' },
        { type: 'ack', correlationId: 'c1' },
        {
          type: 'chess:move',
          payload: {
            duelId: '100',
            move: 'e2e4',
            fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
          },
        },
        { type: 'chess:resign', payload: { duelId: '100' } },
        { type: 'chess:draw_offer', payload: { duelId: '100' } },
        { type: 'chess:draw_accept', payload: { duelId: '100' } },
        { type: 'pong:paddle_input', payload: { duelId: '100', sequenceNumber: 1, paddleY: 250 } },
        { type: 'pong:resign', payload: { duelId: '100' } },
      ];

      for (const msg of sampleMessages) {
        const result = ClientMessageSchema.safeParse(msg);
        expect(result.success, `ClientMessageSchema should parse type="${msg.type}"`).toBe(true);
        if (result.success) {
          expect(result.data.type).toBe(msg.type);
        }
      }
    });
  });
});

// ---------------------------------------------------------------------------
// (b) Server → Client — notifications the worker actually emits
// ---------------------------------------------------------------------------

describe('server → client — outbound notifications validate against shared schemas', () => {
  describe('QueuePositionUpdateSchema', () => {
    it('queue:position_update with position', () => {
      const msg = {
        type: 'queue:position_update',
        payload: { position: 3 },
      };
      const result = QueuePositionUpdateSchema.safeParse(msg);
      expect(result.success).toBe(true);
    });

    it('queue:position_update position=1 (head of queue)', () => {
      const msg = {
        type: 'queue:position_update',
        payload: { position: 1 },
      };
      const result = QueuePositionUpdateSchema.safeParse(msg);
      expect(result.success).toBe(true);
    });
  });

  describe('QueueHeartbeatSchema', () => {
    it('queue:heartbeat with queueDepth', () => {
      const msg = {
        type: 'queue:heartbeat',
        payload: { queueDepth: 12 },
      };
      const result = QueueHeartbeatSchema.safeParse(msg);
      expect(result.success).toBe(true);
    });

    it('queue:heartbeat with queueDepth=0', () => {
      const msg = {
        type: 'queue:heartbeat',
        payload: { queueDepth: 0 },
      };
      const result = QueueHeartbeatSchema.safeParse(msg);
      expect(result.success).toBe(true);
    });
  });
});

// ---------------------------------------------------------------------------
// Negative validation — messages that must NOT parse
// ---------------------------------------------------------------------------

describe('correlationId accepts both UUID and ULID shapes', () => {
  it('accepts UUID with hyphens', () => {
    expect(CorrelationId.safeParse('550e8400-e29b-41d4-a716-446655440000').success).toBe(true);
  });

  it('accepts UUID without hyphens (32 hex chars)', () => {
    expect(CorrelationId.safeParse('550e8400e29b41d4a716446655440000').success).toBe(true);
  });

  it('accepts ULID from generateUlidBranded()', () => {
    const ulid = generateUlidBranded(1_700_000_000_000);
    const result = CorrelationId.safeParse(ulid);
    expect(result.success).toBe(true);
  });

  it('accepts ULID with surrounding whitespace (trims)', () => {
    const ulid = generateUlidBranded(1_700_000_000_000);
    const result = CorrelationId.safeParse(`  ${ulid}  `);
    expect(result.success).toBe(true);
  });
});

describe('inbound validation rejects invalid messages', () => {
  it('rejects auth:siwe with empty signature', () => {
    const result = AuthMessageSchema.safeParse({
      type: 'auth:siwe',
      payload: { message: 'sign', signature: '' },
    });
    expect(result.success).toBe(false);
  });

  it('rejects queue:join with out-of-range tier', () => {
    const result = QueueJoinSchema.safeParse({
      type: 'queue:join',
      payload: { tier: 7 },
    });
    expect(result.success).toBe(false);
  });

  it('rejects duel:choose with invalid choice', () => {
    const result = DuelChooseSchema.safeParse({
      type: 'duel:choose',
      requestId: '01HQ3Z4R5T6V7W8X9Y0ABCDEF0', // valid ULID
      payload: { duelId: '100', choice: 'FOO', timestamp: 1 },
    });
    expect(result.success).toBe(false);
  });

  it('rejects pong:paddle_input with paddleY out of bounds', () => {
    const result = PongPaddleInputSchema.safeParse({
      type: 'pong:paddle_input',
      payload: { duelId: '100', sequenceNumber: 1, paddleY: 50_000 },
    });
    expect(result.success).toBe(false);
  });

  it('rejects chess:move with invalid move length', () => {
    const result = ChessMoveSchema.safeParse({
      type: 'chess:move',
      payload: {
        duelId: '100',
        move: 'e',
        fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
      },
    });
    expect(result.success).toBe(false);
  });
});
