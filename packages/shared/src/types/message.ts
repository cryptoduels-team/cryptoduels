import type { GameType } from './duel';

/** Error codes for the `error` server message. Defined here for type-safe client switching. */
export type ErrorCode =
  | 'AUTH_FAILED'
  | 'AUTH_EXPIRED'
  | 'QUEUE_FULL'
  | 'ALREADY_IN_QUEUE'
  | 'ALREADY_IN_DUEL'
  | 'INVALID_TIER'
  | 'INSUFFICIENT_BALANCE'
  | 'RATE_LIMITED'
  | 'INTERNAL_ERROR';

// Client → Server
export type ClientMessage =
  | {
      readonly type: 'auth:siwe';
      readonly payload: { readonly message: string; readonly signature: string };
    }
  | {
      readonly type: 'queue:join';
      /** tier must be a valid tier ID (1–6) */
      readonly payload: { readonly gameType: GameType; readonly tier: number };
    }
  | { readonly type: 'queue:leave' }
  | { readonly type: 'ack'; readonly correlationId: string }
  | { readonly type: 'ping' };

// Server → Client
export type ServerMessage =
  | {
      readonly type: 'auth:success';
      readonly correlationId: string;
      readonly payload: { readonly address: `0x${string}` };
    }
  | {
      readonly type: 'auth:error';
      readonly payload: { readonly code: ErrorCode; readonly reason: string };
    }
  | {
      readonly type: 'queue:joined';
      readonly correlationId: string;
      readonly payload: {
        readonly gameType: GameType;
        readonly tier: number;
        readonly position: number;
      };
    }
  | { readonly type: 'queue:left' }
  | {
      readonly type: 'match:found';
      /** Client must respond with { type: 'ack', correlationId }. Server retries up to 3x at 5s intervals. */
      readonly correlationId: string;
      readonly payload: {
        /** Decimal string representation of bigint for JSON-safe wire format */
        readonly duelId: string;
        readonly opponent: `0x${string}`;
        readonly gameType: GameType;
        /** Decimal string representation of bigint for JSON-safe wire format */
        readonly entryAmount: string;
      };
    }
  | {
      readonly type: 'duel:resolving';
      /** No correlationId — fire-and-forget progress ping. Retry could arrive after duel:resolved, corrupting UI state. */
      readonly payload: {
        /** Decimal string representation of bigint for JSON-safe wire format */
        readonly duelId: string;
      };
    }
  | {
      readonly type: 'duel:resolved';
      readonly correlationId: string;
      readonly payload: {
        /** Decimal string representation of bigint for JSON-safe wire format */
        readonly duelId: string;
        /**
         * Raw VRF seed. Only sent after on-chain resolution is confirmed.
         * Decimal string representation of bigint for JSON-safe wire format.
         */
        readonly seed: string;
        readonly winner: `0x${string}`;
        readonly gameType: GameType;
      };
    }
  | {
      readonly type: 'duel:cancelled';
      readonly correlationId: string;
      readonly payload: {
        /** Decimal string representation of bigint for JSON-safe wire format */
        readonly duelId: string;
        readonly reason: string;
      };
    }
  | {
      readonly type: 'error';
      readonly payload: { readonly code: ErrorCode; readonly message: string };
    }
  | { readonly type: 'pong' };
