import type { CoinSide, GameType } from './duel.js';

// ──────────────────────────────────────────────────────────────────────────────
// Client → Server message shapes
// ──────────────────────────────────────────────────────────────────────────────

export type ClientMessage =
  | {
      readonly type: 'auth:siwe';
      readonly payload: {
        readonly message: string;
        readonly signature: string;
      };
    }
  | {
      /**
       * Single-use session-resumption token. Reconnects within the TTL
       * window use this instead of a full SIWE sign. Token is 64 hex chars
       * (32 bytes) — hashed server-side, never logged.
       */
      readonly type: 'auth:resume';
      readonly payload: { readonly token: string };
      /** Sequence number of the last message received before disconnect. */
      readonly lastSeq?: number;
    }
  | {
      readonly type: 'queue:join';
      /** tier must be a valid tier ID (1–6) */
      // gameType omitted = instant games pool (server assigns randomly)
      readonly payload: { readonly tier: number; readonly gameType?: GameType };
    }
  | { readonly type: 'queue:leave' }
  | {
      /**
       * Constitution #8 (consentimiento del bot): the client ACCEPTS a bot
       * offer previously sent as `queue:bot_offered`. Exactly once per offer
       * (the worker consumes it — a second accept is a no-op error). Without
       * a live offer the worker answers `ws:error` BOT_NO_PENDING_OFFER.
       */
      readonly type: 'queue:bot_accepted';
    }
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
  | {
      /**
       * Client → server paddle intent.
       * `paddleY` is the TARGET absolute Y in game units (NOT a delta).
       * Server interpolates current Y toward target at ≤ MAX_PADDLE_SPEED·dt.
       * Rate-limited via the dedicated `pong:paddle_input` bucket
       * (capacity 40, refill 30/s) — design §5.3, Open Question 4.
       */
      readonly type: 'pong:paddle_input';
      readonly payload: {
        readonly duelId: string;
        /** Monotonic uint32. Duplicates / backward seq → drop; forward gap ≤ 5 → accept. */
        readonly sequenceNumber: number;
        /** Target Y in game units. Server clamps to legal paddle bounds. */
        readonly paddleY: number;
      };
    }
  | {
      readonly type: 'pong:resign';
      readonly payload: { readonly duelId: string };
    }
  | {
      readonly type: 'commit:submit';
      readonly payload: { readonly duelId: string; readonly txHash: string };
    }
  | {
      readonly type: 'reveal:submit';
      readonly payload: { readonly duelId: string; readonly txHash: string };
    }
  | {
      /**
       * Result report for the settlement consensus (permissionless skill-duel
       * settlement, T2). `outcome` is RELATIVE to the reporting player — the
       * worker resolves the winner slot server-side from the authenticated
       * session. `dispute` is a void request (full refund, no fee). The
       * worker gate is `SettleReportSchema` (apps/worker/src/ws/schemas.ts).
       */
      readonly type: 'settle:report';
      readonly payload: {
        /** Decimal string representation of the uint256 duelId. */
        readonly duelId: string;
        readonly outcome: 'won' | 'lost' | 'dispute';
        /** Optional 32-byte replay hash (the on-chain settlement requires a non-zero one). */
        readonly replayHash?: string;
      };
    }
  | {
      /** EWIO consensus reset — either player clears a stale proposal. */
      readonly type: 'settle:reset';
      readonly payload: { readonly duelId: string };
    }
  | { readonly type: 'ack'; readonly correlationId: string }
  | { readonly type: 'ping' };
