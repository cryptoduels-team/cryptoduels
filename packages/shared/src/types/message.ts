import type { CoinSide, GameType } from './duel.js';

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
  | 'CHOICE_TIMEOUT'
  | 'CHOICE_INVALID'
  | 'ILLEGAL_MOVE'
  | 'NOT_YOUR_TURN'
  | 'CHESS_GAME_NOT_FOUND'
  | 'INVALID_JSON'
  | 'INVALID_MESSAGE'
  | 'UNKNOWN_MESSAGE_TYPE'
  | 'ALREADY_AUTHENTICATED'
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
      // gameType omitted = instant games pool (server assigns randomly)
      readonly payload: { readonly tier: number; readonly gameType?: GameType };
    }
  | { readonly type: 'queue:leave' }
  // Property #8 (MATCHMAKING-CONSTITUTION): client accepts a bot offer.
  // Implicit response to queue:bot_offered. Decline path reuses queue:leave;
  // silence (no message within timeoutMs) is treated as implicit decline.
  | { readonly type: 'queue:bot_accepted' }
  // @security RATE LIMIT: Server MUST rate-limit duel:choose to 1 per duelId per player.
  // Reject duplicates with CHOICE_INVALID error. See blockchain-game-security skill §6f.
  | {
      readonly type: 'duel:choose';
      readonly requestId: string;
      readonly payload: {
        readonly duelId: string;
        readonly choice: CoinSide;
        readonly timestamp: number;
      };
    }
  | {
      readonly type: 'chess:move';
      readonly payload: {
        readonly duelId: string;
        readonly move: string;
        readonly fen: string;
      };
    }
  | {
      readonly type: 'chess:resign';
      readonly payload: { readonly duelId: string };
    }
  | {
      readonly type: 'chess:draw_offer';
      readonly payload: { readonly duelId: string };
    }
  | {
      readonly type: 'chess:draw_accept';
      readonly payload: { readonly duelId: string };
    }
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
      /** No correlationId — auth errors are connection-level, not request-level.
       *  Only one auth:siwe can be in-flight at a time per connection. */
      readonly payload: { readonly code: ErrorCode; readonly reason: string };
    }
  | {
      readonly type: 'queue:joined';
      readonly correlationId: string;
      readonly payload: {
        readonly gameType?: GameType;
        readonly tier: number;
        readonly position: number;
      };
    }
  | {
      readonly type: 'queue:left';
      /** No correlationId — fire-and-forget ack of queue:leave. Losing this is harmless;
       *  client already knows it left. No retry needed.
       *
       *  Payload is optional: present when the server confirms which queue was left
       *  (auto-leave during re-join, or explicit leave when player was actually queued).
       *  Absent for idempotent acks where the player was not in any queue.
       *
       *  `gameType` is optional — `undefined` means the player was in the instant
       *  bucket (random pool, game assigned at pair time). See engram #1681. */
      readonly payload?: { readonly tier: number; readonly gameType?: GameType };
    }
  | {
      readonly type: 'queue:timeout';
      /** No correlationId — fire-and-forget. Sent when the per-player max-wait timer
       *  fires (no match found within `maxQueueWaitMs`). Server has already removed
       *  the player from the queue and cancelled their bot timer. The client uses
       *  `tier` + `gameType` to clear the matching UI state.
       *
       *  `gameType` is optional — `undefined` means the player was in the instant
       *  bucket (random pool, game assigned at pair time). See engram #1681. */
      readonly payload: { readonly tier: number; readonly gameType?: GameType };
    }
  | {
      readonly type: 'queue:bot_offered';
      /** No correlationId — server-initiated push, fire-and-forget. Sent when the
       *  queue timeout fires and BOT_CONSENT_ENABLED is true (Property #8 of
       *  MATCHMAKING-CONSTITUTION). The client MUST respond within `timeoutMs` with
       *  either `queue:bot_accepted` (accept) or `queue:leave` (decline). Silence is
       *  treated as implicit decline — no retry is attempted. The server has already
       *  atomically removed the player from ALL (tier, gameType) buckets at dispatch. */
      readonly payload: {
        readonly tier: number;
        readonly gameType: GameType;
        readonly timeoutMs: number;
      };
    }
  | {
      readonly type: 'match:pending';
      /** No correlationId — fire-and-forget progress notification. Indicates match found,
       *  waiting for on-chain DuelCreated confirmation before sending match:found with duelId. */
      readonly payload: {
        readonly gameType: GameType;
        readonly tier: number;
      };
    }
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
      readonly type: 'duel:vrf_timeout';
      readonly correlationId: string;
      readonly payload: {
        /** Decimal string representation of bigint for JSON-safe wire format */
        readonly duelId: string;
        readonly reason: 'vrf_timeout';
        readonly action: 'cancel_required';
        readonly message: string;
      };
    }
  | {
      readonly type: 'duel:choice_required';
      readonly correlationId: string;
      readonly payload: {
        readonly duelId: string;
        readonly chooser: `0x${string}`;
        readonly timeoutMs: number;
      };
    }
  | {
      readonly type: 'duel:choice_made';
      /** No correlationId — fire-and-forget. Client MUST filter by duelId to ignore stale messages.
       *  May arrive AFTER duel:resolving due to network reordering. */
      readonly payload: {
        readonly duelId: string;
        readonly choice: CoinSide;
        readonly wasManual: boolean;
      };
    }
  | {
      readonly type: 'chess:game_start';
      readonly correlationId: string;
      readonly payload: {
        readonly duelId: string;
        readonly color: 'white' | 'black';
        readonly opponentAddress: `0x${string}`;
        readonly timeMs: number;
      };
    }
  | {
      readonly type: 'chess:move_made';
      /** No correlationId — broadcast to both players after each move */
      readonly payload: {
        readonly duelId: string;
        readonly move: string;
        readonly fen: string;
        readonly whiteTimeMs: number;
        readonly blackTimeMs: number;
      };
    }
  | {
      readonly type: 'chess:game_over';
      readonly correlationId: string;
      readonly payload: {
        readonly duelId: string;
        readonly winner: `0x${string}` | null;
        readonly reason: 'checkmate' | 'timeout' | 'resign' | 'draw' | 'stalemate';
        readonly replayHash: string;
      };
    }
  | {
      readonly type: 'chess:draw_offered';
      /** No correlationId — fire-and-forget notification to opponent */
      readonly payload: {
        readonly duelId: string;
        readonly by: `0x${string}`;
      };
    }
  | {
      readonly type: 'chess:opponent_disconnected';
      /** No correlationId — informational */
      readonly payload: {
        readonly duelId: string;
        readonly gracePeriodMs: number;
      };
    }
  | {
      readonly type: 'duel:force_cancelled';
      /** No correlationId — fire-and-forget. Sent when the Duel Reaper force-cancels a stuck duel. */
      readonly payload: {
        /** Decimal string representation of bigint for JSON-safe wire format */
        readonly duelId: string;
        readonly reason: 'timeout' | 'emergency';
      };
    }
  | {
      readonly type: 'error';
      /** No correlationId — generic error may not correlate to a specific request.
       *  Client uses ErrorCode to determine which flow failed. */
      readonly payload: { readonly code: ErrorCode; readonly message?: string };
    }
  | { readonly type: 'pong' }
  | {
      readonly type: 'matchmaking:stats';
      readonly payload: {
        readonly totalWaiting: number;
        readonly totalInDuel: number;
        readonly online: number;
        readonly tier?: number;
        readonly gameType?: GameType;
        readonly queueDepth?: number;
      };
    };
