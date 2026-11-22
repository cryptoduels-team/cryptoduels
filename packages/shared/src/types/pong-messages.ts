/**
 * Pong server → client message shapes.
 *
 * Extracted from `message-server.ts` (F3-G7 400-LoC cap) — a pure move: the
 * union members and their comments are unchanged. `message-server.ts` imports
 * `PongServerMessages` and spreads it into `ServerMessage`, so every existing
 * import (`@cryptoduels/shared/types/message`, `message-server`) keeps working.
 */

import type { PongStateSnapshot } from '../games/pong/types.js';

/** WsErrorNumber lives in message-server; the error member stays there. This
 *  file declares no error code — only pong gameplay messages. */
export type PongServerMessages =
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
  | { readonly type: 'pong' };
