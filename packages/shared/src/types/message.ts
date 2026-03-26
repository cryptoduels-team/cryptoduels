import type { GameType } from './duel';

// Client → Server
export type ClientMessage =
  | { readonly type: 'auth:siwe'; readonly payload: { message: string; signature: string } }
  | {
      readonly type: 'queue:join';
      /** tier must be a valid tier ID (1–6) */
      readonly payload: { gameType: GameType; tier: number };
    }
  | { readonly type: 'queue:leave' }
  | { readonly type: 'ack'; readonly correlationId: string }
  | { readonly type: 'ping' };

// Server → Client
export type ServerMessage =
  | { readonly type: 'auth:success'; readonly payload: { address: `0x${string}` } }
  | { readonly type: 'auth:error'; readonly payload: { reason: string } }
  | {
      readonly type: 'queue:joined';
      readonly payload: { gameType: GameType; tier: number; position: number };
    }
  | { readonly type: 'queue:left' }
  | {
      readonly type: 'match:found';
      /** Server includes correlationId for delivery ACK — client must respond with { type: 'ack', correlationId } */
      readonly correlationId: string;
      readonly payload: {
        /** Decimal string representation of bigint for JSON-safe wire format */
        duelId: string;
        opponent: `0x${string}`;
        gameType: GameType;
        /** Decimal string representation of bigint for JSON-safe wire format */
        entryAmount: string;
      };
    }
  | {
      readonly type: 'duel:resolving';
      readonly correlationId: string;
      readonly payload: {
        /** Decimal string representation of bigint for JSON-safe wire format */
        duelId: string;
      };
    }
  | {
      readonly type: 'duel:resolved';
      readonly correlationId: string;
      readonly payload: {
        /** Decimal string representation of bigint for JSON-safe wire format */
        duelId: string;
        /** Decimal string representation of bigint for JSON-safe wire format */
        seed: string;
        winner: `0x${string}`;
      };
    }
  | { readonly type: 'error'; readonly payload: { code: string; message: string } }
  | { readonly type: 'pong' };
