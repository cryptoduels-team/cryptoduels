import type { PongStateSnapshot } from '../games/pong/types.js';
import type { CoinSide, GameType } from './duel.js';
import type { WsErrorCode } from './ws-error-codes.js';

/** Numeric wire format for WS error codes. */
export type WsErrorNumber = (typeof WsErrorCode)[keyof typeof WsErrorCode];

// ──────────────────────────────────────────────────────────────────────────────
// Server → Client message shapes
// ──────────────────────────────────────────────────────────────────────────────

export type ServerMessage =
  | {
      readonly type: 'auth:success';
      readonly correlationId: string;
      readonly payload: {
        readonly address: `0x${string}`;
        /**
         * Single-use session-resumption token (64 hex chars).
         * Absent when Redis is unavailable.
         */
        readonly resumeToken?: string;
      };
    }
  | {
      readonly type: 'auth:error';
      /** No correlationId — auth errors are connection-level, not request-level.
       *  Only one auth:siwe can be in-flight at a time per connection. */
      readonly payload: { readonly code: WsErrorNumber; readonly reason: string };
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
      /**
       * Server-pushed queue position update. Fire-and-forget — clients MUST
       * apply unconditionally. Position is 1-based (no zeroes or negatives).
       */
      readonly type: 'queue:position_update';
      readonly payload: { readonly position: number };
    }
  | {
      /**
       * Server-pushed queue depth heartbeat. Fire-and-forget — sent at a
       * 5-second interval so the lobby UI can reflect current wait times.
       */
      readonly type: 'queue:heartbeat';
      readonly payload: { readonly queueDepth: number };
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
      readonly payload?: {
        readonly tier: number;
        readonly gameType?: GameType;
      };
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
      /**
       * Constitution #8 (consentimiento del bot): the worker OFFERS a bot
       * opponent — never injects one. Sent together with `queue:timeout` when
       * the player's max-wait expires. The client DECIDES:
       * `queue:bot_accepted` proceeds (the bot joins the offered tier/game),
       * `queue:leave` or silence declines (silence after `expiresInMs` is a
       * decline server-side). The offer is single-use.
       */
      readonly type: 'queue:bot_offered';
      readonly payload: {
        readonly tier: number;
        readonly gameType?: GameType;
        /** Offer decision window (ms). Silence past it is a decline. */
        readonly expiresInMs: number;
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
      /**
       * The queue paired both players (ADR-0036); this is the one message that
       * tells them to create the duel on-chain themselves. Sent to both
       * players immediately: either may call `createDuelFromQueue`, and the
       * vault enforces first-creator-wins — it reverts the second call with
       * `NotReady`. `role` is a client-side tiebreaker only, not an on-chain
       * constraint. NOT a duel: only a confirmed on-chain DuelCreated may
       * claim that, and that is `match:found` (property #7).
       */
      readonly type: 'match:commit_required';
      readonly payload: {
        readonly role: 'creator' | 'joiner';
        readonly opponent: `0x${string}`;
        readonly gameType: GameType;
        readonly tier: number;
        /**
         * Absolute server-clock deadline (unix seconds) when the commit window
         * expires. Sent for debugging/observability; the web reducer does NOT
         * store it verbatim — it derives a LOCAL deadline at message receipt
         * (receipt instant + remaining window). Gating on the server deadline
         * against the client clock disabled the create-duel CTA permanently
         * for devices whose clock runs ahead (both instants of a relative
         * window use the same client clock, so skew cancels; the cost is the
         * sub-second network latency correction).
         */
        readonly expiresAt: number;
        /**
         * Relative commit window in ms, sent alongside `expiresAt` during the
         * alias window; remove it (and the web reducer's local derivation
         * fallback) once no client older than two releases can still be
         * connected.
         */
        readonly expiresInMs?: number;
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
        /**
         * Source of resolution: 'vrf' (normal VRF callback) or 'fallback'
         * (operator-initiated resolveFallback). Always present.
         */
        readonly resolutionSource?: 'vrf' | 'fallback';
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
        /** Machine token — mirrors the web `DuelCancelReason`. `expired` (ADR-0021):
         *  on-chain deadline passed, permissionless refund by any third party.
         *
         *  NOTE: `timeout` was removed as a productive wire token — the worker
         *  now resolves fallback correctly (duel:resolved with resolutionSource:
         *  'fallback'). A rolling deploy may still send it from an outdated
         *  worker; the web's game-reducer tolerates unknown tokens (falls back
         *  to 'emergency') so the UI never crashes.
         *  */
        readonly reason: 'emergency' | 'expired' | 'dispute';
      };
    }
  | {
      /**
       * Settlement consensus state broadcast to both players of a skill duel
       * (odd/tasks/permissionless-settlement.md, T2). No correlationId —
       * fire-and-forget (same pattern as duel:choice_made); the authoritative
       * terminal outcome arrives via the existing `duel:resolved` /
       * `duel:force_cancelled` messages.
       *
       * `disagreed` is the user-visible void request (ChainEsport dispute
       * machine): the duel is voided — both stakes return, no fee — via the
       * existing cancelDuel/expire ladder; no new on-chain state.
       */
      readonly type: 'settle:consensus';
      readonly payload: {
        /** Decimal string representation of bigint for JSON-safe wire format. */
        readonly duelId: string;
        /** `proposed` (first tap locked the proposal) | `agreed` (settlement
         *  submitting) | `disagreed` (voided) | `reset` (stale proposal cleared). */
        readonly state: 'proposed' | 'agreed' | 'disagreed' | 'reset';
        /** Slot of the player that locked the proposal (absent on `reset`). */
        readonly proposedBy?: 'p1' | 'p2';
        /** Server-resolved winner slot (absent on `reset`). */
        readonly winner?: 'p1' | 'p2';
      };
    }
  | {
      readonly type: 'error';
      /** No correlationId — generic error may not correlate to a specific request.
       *  Client uses WsErrorNumber (numeric wire format) to determine which flow failed. */
      readonly payload: { readonly code: WsErrorNumber; readonly message?: string };
    }
  | {
      /** Initial Pong duel setup. Ack'd; server retries 3× at 5 s. Includes seed for mulberry32 (public — authoritative server makes prediction useless). */
      readonly type: 'pong:game_start';
      readonly correlationId: string;
      readonly payload: {
        readonly duelId: string;
        readonly side: 'left' | 'right';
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
      readonly type: 'pong:state_snapshot';
      readonly payload: PongStateSnapshot;
    }
  | {
      /**
       * Discrete point event. Ack'd so the UI animation/sound fires exactly
       * once even if the scored→serving snapshot is dropped. Includes a
       * `keyframe` snapshot to anchor the client mid-transition.
       */
      readonly type: 'pong:score_update';
      readonly correlationId: string;
      readonly payload: {
        readonly duelId: string;
        readonly scorer: 'p1' | 'p2';
        readonly newScore: { readonly p1: number; readonly p2: number };
        readonly nextServeTowards: 'left' | 'right';
        readonly keyframe: PongStateSnapshot;
      };
    }
  | {
      /** Opponent socket entered the 5 s grace window. Ack'd because this starts a forfeit timer with fund implications. */
      readonly type: 'pong:opponent_disconnected';
      readonly correlationId: string;
      readonly payload: { readonly duelId: string; readonly graceMs: 5000 };
    }
  | {
      /** Opponent reconnected within grace; banner dismisses. Ack'd to cancel the matching countdown reliably. */
      readonly type: 'pong:opponent_reconnected';
      readonly correlationId: string;
      readonly payload: { readonly duelId: string };
    }
  | {
      readonly type: 'pong:game_over';
      readonly correlationId: string;
      readonly payload: {
        readonly duelId: string;
        readonly winner: 'p1' | 'p2' | null;
        readonly reason: 'points' | 'time' | 'forfeit' | 'sudden_death' | 'golden_goal' | 'draw';
        /** 0x-prefixed 32-byte hex of `keccak256(JSON.stringify(replayLog))`. */
        readonly replayHash: `0x${string}`;
        readonly finalScore: { readonly p1: number; readonly p2: number };
        /** Human-readable, Spanish RAE — for the result modal. */
        readonly finalReason: string;
      };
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
