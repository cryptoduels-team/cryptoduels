import type { PongStateSnapshot } from "../games/pong/types.js";
import type { CoinSide, GameType } from "./duel.js";

/** Error codes for the `error` server message. Defined here for type-safe client switching. */
export type ErrorCode =
  | "AUTH_FAILED"
  | "AUTH_EXPIRED"
  | "QUEUE_FULL"
  | "ALREADY_IN_QUEUE"
  | "ALREADY_IN_DUEL"
  | "INVALID_TIER"
  | "INSUFFICIENT_BALANCE"
  | "RATE_LIMITED"
  | "CHOICE_TIMEOUT"
  | "CHOICE_INVALID"
  | "ILLEGAL_MOVE"
  | "NOT_YOUR_TURN"
  | "CHESS_GAME_NOT_FOUND"
  | "PONG_GAME_NOT_FOUND"
  | "INVALID_JSON"
  | "INVALID_MESSAGE"
  | "UNKNOWN_MESSAGE_TYPE"
  | "ALREADY_AUTHENTICATED"
  | "INTERNAL_ERROR"
  | "COOLDOWN_ACTIVE"
  | "DUPLICATE_REQUEST_ID";

// Client → Server
export type ClientMessage =
  | {
      readonly type: "auth:siwe";
      readonly payload: {
        readonly message: string;
        readonly signature: string;
      };
    }
  | {
      readonly type: "queue:join";
      /** tier must be a valid tier ID (1–6) */
      // gameType omitted = instant games pool (server assigns randomly)
      readonly payload: { readonly tier: number; readonly gameType?: GameType };
    }
  | { readonly type: "queue:leave" }
  // Property #8 (MATCHMAKING-CONSTITUTION): client accepts a bot offer.
  // Implicit response to queue:bot_offered. Decline path reuses queue:leave;
  // silence (no message within timeoutMs) is treated as implicit decline.
  | { readonly type: "queue:bot_accepted" }
  // @security RATE LIMIT: Server MUST rate-limit duel:choose to 1 per duelId per player.
  // Reject duplicates with CHOICE_INVALID error. See blockchain-game-security skill §6f.
  | {
      readonly type: "duel:choose";
      readonly requestId: string;
      readonly payload: {
        readonly duelId: string;
        readonly choice: CoinSide;
        readonly timestamp: number;
      };
    }
  | {
      readonly type: "chess:move";
      readonly payload: {
        readonly duelId: string;
        readonly move: string;
        readonly fen: string;
      };
    }
  | {
      readonly type: "chess:resign";
      readonly payload: { readonly duelId: string };
    }
  | {
      readonly type: "chess:draw_offer";
      readonly payload: { readonly duelId: string };
    }
  | {
      readonly type: "chess:draw_accept";
      readonly payload: { readonly duelId: string };
    }
  | {
      /**
       * Client → server paddle intent.
       * `paddleY` is the TARGET absolute Y in game units (NOT a delta).
       * Server interpolates current Y toward target at ≤ MAX_PADDLE_SPEED·dt.
       * Rate-limited via the dedicated `pong:paddle_input` bucket
       * (capacity 40, refill 30/s) — design §5.3, Open Question 4.
       */
      readonly type: "pong:paddle_input";
      readonly payload: {
        readonly duelId: string;
        /** Monotonic uint32. Duplicates / backward seq → drop; forward gap ≤ 5 → accept. */
        readonly sequenceNumber: number;
        /** Target Y in game units. Server clamps to legal paddle bounds. */
        readonly paddleY: number;
      };
    }
  | {
      readonly type: "pong:resign";
      readonly payload: { readonly duelId: string };
    }
  | { readonly type: "ack"; readonly correlationId: string }
  | { readonly type: "ping" };

// Server → Client
export type ServerMessage =
  | {
      readonly type: "auth:success";
      readonly correlationId: string;
      readonly payload: { readonly address: `0x${string}` };
    }
  | {
      readonly type: "auth:error";
      /** No correlationId — auth errors are connection-level, not request-level.
       *  Only one auth:siwe can be in-flight at a time per connection. */
      readonly payload: { readonly code: ErrorCode; readonly reason: string };
    }
  | {
      readonly type: "queue:joined";
      readonly correlationId: string;
      readonly payload: {
        readonly gameType?: GameType;
        readonly tier: number;
        readonly position: number;
      };
    }
  | {
      /**
       * Server-pushed queue position update. Fire-and-forget — clients MUST
       * apply unconditionally. Position is 1-based (no zeroes or negatives).
       */
      readonly type: "queue:position_update";
      readonly payload: { readonly position: number };
    }
  | {
      /**
       * Server-pushed queue depth heartbeat. Fire-and-forget — sent at a
       * 5-second interval so the lobby UI can reflect current wait times.
       */
      readonly type: "queue:heartbeat";
      readonly payload: { readonly queueDepth: number };
    }
  | {
      readonly type: "queue:left";
      /** No correlationId — fire-and-forget ack of queue:leave. Losing this is harmless;
       *  client already knows it left. No retry needed.
       *
       *  Payload is optional: present when the server confirms which queue was left
       *  (auto-leave during re-join, or explicit leave when player was actually queued).
       *  Absent for idempotent acks where the player was not in any queue.
       *
       *  `gameType` is optional — `undefined` means the player was in the instant
       *  bucket (random pool, game assigned at pair time). See engram #1681. */
      readonly payload?: {
        readonly tier: number;
        readonly gameType?: GameType;
      };
    }
  | {
      readonly type: "queue:timeout";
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
      readonly type: "queue:bot_offered";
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
      readonly type: "match:pending";
      /** No correlationId — fire-and-forget progress notification. Indicates match found,
       *  waiting for on-chain DuelCreated confirmation before sending match:found with duelId. */
      readonly payload: {
        readonly gameType: GameType;
        readonly tier: number;
      };
    }
  | {
      readonly type: "match:found";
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
      readonly type: "duel:resolving";
      /** No correlationId — fire-and-forget progress ping. Retry could arrive after duel:resolved, corrupting UI state. */
      readonly payload: {
        /** Decimal string representation of bigint for JSON-safe wire format */
        readonly duelId: string;
      };
    }
  | {
      readonly type: "duel:resolved";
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
      readonly type: "duel:cancelled";
      readonly correlationId: string;
      readonly payload: {
        /** Decimal string representation of bigint for JSON-safe wire format */
        readonly duelId: string;
        readonly reason: string;
      };
    }
  | {
      readonly type: "duel:vrf_timeout";
      readonly correlationId: string;
      readonly payload: {
        /** Decimal string representation of bigint for JSON-safe wire format */
        readonly duelId: string;
        readonly reason: "vrf_timeout";
        readonly action: "cancel_required";
        readonly message: string;
      };
    }
  | {
      readonly type: "duel:choice_required";
      readonly correlationId: string;
      readonly payload: {
        readonly duelId: string;
        readonly chooser: `0x${string}`;
        readonly timeoutMs: number;
      };
    }
  | {
      readonly type: "duel:choice_made";
      /** No correlationId — fire-and-forget. Client MUST filter by duelId to ignore stale messages.
       *  May arrive AFTER duel:resolving due to network reordering. */
      readonly payload: {
        readonly duelId: string;
        readonly choice: CoinSide;
        readonly wasManual: boolean;
      };
    }
  | {
      readonly type: "chess:game_start";
      readonly correlationId: string;
      readonly payload: {
        readonly duelId: string;
        readonly color: "white" | "black";
        readonly opponentAddress: `0x${string}`;
        readonly timeMs: number;
      };
    }
  | {
      readonly type: "chess:move_made";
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
      readonly type: "chess:game_over";
      readonly correlationId: string;
      readonly payload: {
        readonly duelId: string;
        readonly winner: `0x${string}` | null;
        readonly reason:
          "checkmate" | "timeout" | "resign" | "draw" | "stalemate";
        readonly replayHash: string;
      };
    }
  | {
      readonly type: "chess:draw_offered";
      /** No correlationId — fire-and-forget notification to opponent */
      readonly payload: {
        readonly duelId: string;
        readonly by: `0x${string}`;
      };
    }
  | {
      readonly type: "chess:opponent_disconnected";
      /** No correlationId — informational */
      readonly payload: {
        readonly duelId: string;
        readonly gracePeriodMs: number;
      };
    }
  | {
      readonly type: "duel:force_cancelled";
      /** No correlationId — fire-and-forget. Sent when the Duel Reaper force-cancels a stuck duel. */
      readonly payload: {
        /** Decimal string representation of bigint for JSON-safe wire format */
        readonly duelId: string;
        readonly reason: "timeout" | "emergency";
      };
    }
  | {
      readonly type: "error";
      /** No correlationId — generic error may not correlate to a specific request.
       *  Client uses ErrorCode to determine which flow failed. */
      readonly payload: { readonly code: ErrorCode; readonly message?: string };
    }
  | {
      /** Initial Pong duel setup. Ack'd; server retries 3× at 5 s. Includes seed for mulberry32 (public — authoritative server makes prediction useless). */
      readonly type: "pong:game_start";
      readonly correlationId: string;
      readonly payload: {
        readonly duelId: string;
        readonly side: "left" | "right";
        readonly opponentAddress: `0x${string}`;
        readonly seed: number;
        readonly fieldDimensions: { readonly width: 800; readonly height: 500 };
        readonly paddleConfig: {
          readonly width: number;
          readonly height: number;
          readonly margin: number;
          readonly maxSpeed: number;
        };
        readonly ballConfig: {
          readonly size: number;
          readonly initialSpeed: number;
          readonly maxSpeed: number;
          readonly speedIncrement: number;
        };
        readonly pointsToWin: 5;
        readonly gameDurationMs: 60_000;
        readonly snapshotRateHz: 30;
        /** `Date.now()` at game-start emission — clients align their tick base. */
        readonly serverTimeMs: number;
      };
    }
  | {
      /**
       * Authoritative tick broadcast at 30 Hz. NO correlationId — fire-and-forget.
       * Losing a snapshot is benign; the next one arrives in ~33 ms and the
       * client reconciler replays unacked inputs on top. Backpressure on this
       * stream is what `ws:broadcast_skipped` surfaces (P0).
       */
      readonly type: "pong:state_snapshot";
      readonly payload: PongStateSnapshot;
    }
  | {
      /**
       * Discrete point event. Ack'd so the UI animation/sound fires exactly
       * once even if the scored→serving snapshot is dropped. Includes a
       * `keyframe` snapshot to anchor the client mid-transition.
       */
      readonly type: "pong:score_update";
      readonly correlationId: string;
      readonly payload: {
        readonly duelId: string;
        readonly scorer: "p1" | "p2";
        readonly newScore: { readonly p1: number; readonly p2: number };
        readonly nextServeTowards: "left" | "right";
        readonly keyframe: PongStateSnapshot;
      };
    }
  | {
      /** Opponent socket entered the 5 s grace window. Ack'd because this starts a forfeit timer with fund implications. */
      readonly type: "pong:opponent_disconnected";
      readonly correlationId: string;
      readonly payload: { readonly duelId: string; readonly graceMs: 5000 };
    }
  | {
      /** Opponent reconnected within grace; banner dismisses. Ack'd to cancel the matching countdown reliably. */
      readonly type: "pong:opponent_reconnected";
      readonly correlationId: string;
      readonly payload: { readonly duelId: string };
    }
  | {
      readonly type: "pong:game_over";
      readonly correlationId: string;
      readonly payload: {
        readonly duelId: string;
        readonly winner: "p1" | "p2" | null;
        readonly reason:
          "points" | "time" | "forfeit" | "sudden_death" | "draw";
        /** 0x-prefixed 32-byte hex of `keccak256(JSON.stringify(replayLog))`. */
        readonly replayHash: `0x${string}`;
        readonly finalScore: { readonly p1: number; readonly p2: number };
        /** Human-readable, Spanish RAE — for the result modal. */
        readonly finalReason: string;
      };
    }
  | { readonly type: "pong" }
  | {
      readonly type: "matchmaking:stats";
      readonly payload: {
        readonly totalWaiting: number;
        readonly totalInDuel: number;
        readonly online: number;
        readonly tier?: number;
        readonly gameType?: GameType;
        readonly queueDepth?: number;
      };
    };
