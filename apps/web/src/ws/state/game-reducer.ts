/**
 * `gameReducer` — pure state machine for matchmaking + duel lifecycle.
 *
 * Extracted from `WebSocketProvider.tsx` (P4.4 R1 — file size compliance +
 * gives the property tests a stable lib-style import path).
 *
 * Phases (monotonic except for the explicit reset/play-again paths):
 *   idle → searching → pending → matched → resolving → resolved
 *
 * Reset paths (regression allowed):
 *   - RESET / RESET_MATCH                → any → idle
 *   - duel:cancelled / duel:force_cancelled → any → idle
 *   - error during searching             → searching → idle
 *
 * Play-again path:
 *   - queue:joined from resolved         → resolved → searching
 *
 * @security This reducer is the single source of truth for client-side
 *   match state. A regression that allowed `duel:resolved` from a
 *   pre-`matched` phase would freeze the UI in a fake "you won" state
 *   without an on-chain anchor — fund-display divergence.
 *
 * Type declarations and initial state live in `./game-state.ts`
 * (AGENTS.md 400-line compliance split).
 */

import { wsLog } from '@/ws/lib/ws-log';
import { type Action, type GameState, INITIAL_GAME_STATE } from '@/ws/state/game-state';

/** Bot address from env — used to detect bot opponents on the client side */
const BOT_ADDRESS = (process.env.NEXT_PUBLIC_BOT_ADDRESS ?? '').toLowerCase();

export function gameReducer(state: GameState, action: Action): GameState {
  if (action.type === 'RESET') return INITIAL_GAME_STATE;
  if (action.type === 'RESET_MATCH') {
    return {
      ...state,
      matchPhase: 'idle',
      activeDuelId: null,
      opponent: null,
      isOpponentBot: false,
      queuePosition: null,
      matchedGameType: null,
      matchedTierId: null,
      forceCancelledDuel: null,
      pendingGameStart: null,
      pendingPongGameStart: null,
      pongOpponentDisconnect: null,
      commitRequired: null,
      // A stale bot offer must never survive an explicit start-over (#8).
      botOffer: null,
      // Clear lastError: derivePhase() freezes UI on stale errors (RESET_MATCH = explicit start-over).
      lastError: null,
      // NOTE: lastDuelId is intentionally NOT cleared here. It persists through
      // play-again so the match:found guard can discriminate fresh vs stale
      // messages arriving in the idle window before queue:joined is processed.
      // RESET (full disconnect) clears it via INITIAL_GAME_STATE.
    };
  }
  if (action.type === 'CLEAR_PENDING_GAME_START') return { ...state, pendingGameStart: null };
  if (action.type === 'CLEAR_FORCE_CANCELLED') return { ...state, forceCancelledDuel: null };
  if (action.type === 'CLEAR_PENDING_PONG_GAME_START')
    return { ...state, pendingPongGameStart: null };
  if (action.type !== 'WS_MESSAGE') return state;

  const msg = action.payload;
  switch (msg.type) {
    case 'error':
      return {
        ...state,
        lastError: msg.payload.code,
        // Reset to idle if still searching — the queue:join failed
        matchPhase: state.matchPhase === 'searching' ? 'idle' : state.matchPhase,
        // A connection error kills the match:commit_required state
        commitRequired: null,
      };
    case 'queue:joined': {
      // Guard: only accept from idle, searching, or resolved (play-again flow).
      // A stale queue:joined arriving during pending/matched/resolving must NOT
      // overwrite matchedGameType/matchedTierId or reset matchPhase.
      if (
        state.matchPhase !== 'idle' &&
        state.matchPhase !== 'resolved' &&
        state.matchPhase !== 'searching'
      )
        return state;
      return {
        ...state,
        queuePosition: msg.payload.position,
        matchedGameType: msg.payload.gameType ?? null,
        matchedTierId: msg.payload.tier,
        matchPhase: 'searching',
        duelResult: null,
        lastError: null,
        commitRequired: null,
        // A new search invalidates any pending bot offer (#8): the player is
        // in the queue again, not deciding on a bot.
        botOffer: null,
      };
    }
    case 'queue:left':
      // Guard: process queue:left only when the local state ALREADY expects
      // to leave — 'idle' (post RESET_MATCH cancel flow). If the player
      // re-joined (matchPhase='searching' or beyond), this is a stale
      // queue:left from the previous search.
      if (state.matchPhase !== 'idle') return state;
      return {
        ...state,
        matchPhase: 'idle',
        activeDuelId: null,
        opponent: null,
        isOpponentBot: false,
        queuePosition: null,
        matchedGameType: null,
        matchedTierId: null,
        forceCancelledDuel: null,
        pendingGameStart: null,
        commitRequired: null,
      };
    case 'queue:position_update':
      // Only meaningful during active queue search — stale position pings
      // after a match is found or queue:left must NOT overwrite queuePosition.
      if (state.matchPhase !== 'searching') return state;
      return { ...state, queuePosition: msg.payload.position };
    case 'queue:heartbeat':
      // Defensive no-op: server periodically pings while the player waits in
      // the queue. No state change needed — just silence unexpected messages.
      if (state.matchPhase !== 'searching') return state;
      return state;
    case 'queue:bot_offered': {
      // Constitution #8: the worker offered a bot after the player's max-wait
      // expired. Store the offer for the UI (accept/decline); matchPhase stays
      // 'searching' — the player is visibly still waiting, now with a choice.
      // The deadline is client-derived (CM.9-11 semantics: relative window
      // wins; 0 stays the honest floor).
      const nowSec = Math.floor(Date.now() / 1000);
      const expiresAt = nowSec + Math.max(0, Math.floor(msg.payload.expiresInMs / 1000));
      return {
        ...state,
        botOffer: {
          tier: msg.payload.tier,
          gameType: msg.payload.gameType,
          expiresAt,
        },
      };
    }
    case 'match:pending':
      // guard: valid from 'searching' (human match arriving).
      // All phase transitions clear lastError (P4.4: stale errors freeze UI).
      if (state.matchPhase !== 'searching') return state;
      return {
        ...state,
        matchPhase: 'pending',
        matchedGameType: msg.payload.gameType,
        matchedTierId: msg.payload.tier,
        queuePosition: null,
        lastError: null,
      };
    case 'match:found': {
      // Play-again idle window guard: match:found may arrive in 'idle' if
      // handlePlayAgain dispatched RESET_MATCH and the server matched the
      // player BEFORE queue:joined was processed (instant re-match race).
      // Accept ONLY when lastDuelId is set (player resolved a prior duel this
      // session = play-again context) AND the incoming duelId is FRESH (not the
      // same duel being replayed). When lastDuelId is null the player was only
      // searching when RESET fired (disconnect) — drop to preserve R.22.
      if (state.matchPhase === 'idle') {
        if (state.lastDuelId === null || msg.payload.duelId === state.lastDuelId) return state;
        // Fresh duelId during play-again idle window — fall through to accept.
      }
      // Idempotency: ignore duplicate match:found for same duel
      if (state.matchPhase === 'matched' && state.activeDuelId === msg.payload.duelId) return state;
      // Stale match:found arriving after the duel already started resolving
      // or finished resolving (e.g. WS reconnect replays the queue tail):
      // absorb it — phase MUST NOT regress from resolving/resolved → matched.
      // Mirrors the absorbing guards on match:pending and duel:resolving.
      // Caught by INV-MonotonicMatchPhase property test (P4.4 baseline).
      if (state.matchPhase === 'resolving' || state.matchPhase === 'resolved') return state;
      const opponentAddr = msg.payload.opponent;
      const isBot = BOT_ADDRESS !== '' && opponentAddr.toLowerCase() === BOT_ADDRESS;
      return {
        ...state,
        activeDuelId: msg.payload.duelId,
        opponent: opponentAddr,
        isOpponentBot: isBot,
        matchedGameType: msg.payload.gameType,
        matchPhase: 'matched',
        queuePosition: null,
        forceCancelledDuel: null,
        // Entering a fresh `matched` state: the previous duel's result must not
        // leak. The normal play-again path already cleared it via queue:joined;
        // the idle-window accept path (lastDuelId fresh) skips queue:joined, so
        // clear it here too — keeps `matched` free of any prior `duelResult`.
        duelResult: null,
        // Hygiene: clear any transient error so a stale `lastError` does not
        // survive a confirmed match (Fix 5 — matchmaking feedback hardening).
        lastError: null,
        // The duel is now on-chain — clear the commit-required state.
        commitRequired: null,
      };
    }
    case 'match:commit_required': {
      // Guard: only process from 'searching' — the server only sends this
      // after pairing a player who is actively waiting. A stale commit
      // required from a previous session must not resurrect the state.
      if (state.matchPhase !== 'searching') return state;
      // Hygiene: clear stale errors so the commit-required CTA is visible.
      //
      // The LOCAL deadline is derived ONCE at message receipt, not the wire's
      // absolute `expiresAt`: both the countdown and the create-duel CTA gate
      // compare it to the CLIENT clock, and a device clock minutes ahead (real
      // on phones) sees the server deadline already past → CTA permanently
      // disabled while the sweeper keeps re-pairing the player with the stake
      // escrowed. The relative window (`expiresInMs`, still sent by the worker
      // during the alias window) measured from receipt is skew-immune — both
      // instants use the client clock — and only loses the sub-second network
      // latency correction. Without it (pre-alias worker or missing fields)
      // the window is already over: 0 renders 0:00 and the CTA stays disabled
      // instead of a misleading countdown.
      // (game-state keeps `expiresAt` a plain `number`, so the missing case is
      // coerced here, at the wire boundary.)
      const nowSec = Math.floor(Date.now() / 1000);
      // 0 (not nowSec) is the honest floor when no deadline field arrived:
      // the window is already over, so the UI shows 0:00 and the CTA stays
      // disabled instead of a misleading full countdown.
      const expiresAt =
        msg.payload.expiresInMs !== undefined
          ? nowSec + Math.floor(msg.payload.expiresInMs / 1000)
          : msg.payload.expiresAt !== undefined
            ? nowSec + Math.max(0, msg.payload.expiresAt - nowSec)
            : 0;
      return {
        ...state,
        opponent: msg.payload.opponent,
        matchedGameType: msg.payload.gameType,
        matchedTierId: msg.payload.tier,
        matchPhase: 'searching',
        commitRequired: {
          opponent: msg.payload.opponent,
          gameType: msg.payload.gameType,
          tier: msg.payload.tier,
          // Local deadline (receipt + window), never the wire value verbatim:
          // countdown and CTA gate compare it to the client clock, so storing
          // the server's absolute deadline would disable the CTA on skewed
          // devices.
          expiresAt,
        },
        lastError: null,
      };
    }
    case 'duel:resolving':
      // guard: only valid from 'matched'
      if (state.matchPhase !== 'matched') return state;
      return {
        ...state,
        matchPhase: 'resolving',
      };
    case 'duel:resolved':
      // Phase guard: only accept duel:resolved from `matched` or `resolving`.
      // A pre-`matched` phase has no `activeDuelId` yet — accepting `resolved`
      // there would set `duelResult` with a duelId the client never tracked,
      // producing a fake "you won" UI without an on-chain anchor (fund-display
      // divergence). Caught by Sonnet adversarial review (P4.4 R1, Finding 1).
      // The `resolved + sameDuelId` idempotency case (server retry) is also a
      // no-op and falls through this same return.
      if (state.matchPhase !== 'matched' && state.matchPhase !== 'resolving') return state;
      // duelId guard: reconnect-replay can deliver a stale `duel:resolved` for a
      // PREVIOUS duel while the client is now `matched` for a NEW duel. Without
      // this guard, the previous duel's `winner` would overwrite `duelResult`
      // for a duelId the user is no longer playing — same fund-display
      // divergence pattern as F1, by a different trigger path. Caught by Sonnet
      // adversarial R2 (P4.4 R2, Finding R2-1).
      if (state.activeDuelId !== null && state.activeDuelId !== msg.payload.duelId) return state;
      return {
        ...state,
        matchPhase: 'resolved',
        lastDuelId: msg.payload.duelId,
        duelResult: {
          duelId: msg.payload.duelId,
          seed: msg.payload.seed,
          winner: msg.payload.winner,
          gameType: msg.payload.gameType,
          resolutionSource: msg.payload.resolutionSource,
        },
      };
    case 'duel:cancelled':
      // The createDuelSaga emits duel:cancelled (duelId "0") on a FAILED
      // createDuel and has ALREADY re-queued the player server-side
      // (compensate → addPlayer). Recover to 'searching' so the elapsed timer
      // resumes AND the server's retry (match:pending) is not dropped by
      // the 'searching'-only phase guards.
      //
      // Recovery applies ONLY from a PRE-MATCH phase ('pending').
      // Checking activeDuelId alone is insufficient: a player who cancelled
      // (handleCancel → RESET_MATCH → 'idle', activeDuelId null, navigating to
      // /lobby) while the saga's createDuel was in flight would otherwise be
      // resurrected into 'searching' by the delayed duel:cancelled — against
      // their explicit cancel. From 'idle' we absorb. A real duel cancel
      // (activeDuelId set: matched/resolving) resets to 'idle' below.
      if (state.activeDuelId === null) {
        if (state.matchPhase !== 'pending') {
          return state; // absorb — user already cancelled (idle) or not in a match attempt
        }
        return {
          ...state,
          opponent: null,
          isOpponentBot: false,
          matchPhase: 'searching',
          duelResult: null,
          pendingGameStart: null,
          pendingPongGameStart: null,
          pongOpponentDisconnect: null,
          commitRequired: null,
        };
      }
      return {
        ...state,
        activeDuelId: null,
        opponent: null,
        isOpponentBot: false,
        matchPhase: 'idle',
        duelResult: null,
        pendingGameStart: null,
        pendingPongGameStart: null,
        pongOpponentDisconnect: null,
        commitRequired: null,
      };
    case 'duel:force_cancelled': {
      const { duelId, reason } = msg.payload ?? {};
      // Computed up front so BOTH log paths report the same field set — a
      // malformed payload can then be triaged from a single log line.
      // `rawReason` is captured as `unknown` first: inside the `!reasonValid`
      // branch the declared union is already narrowed to `never`, which would
      // make the diagnostic read below unreachable to the type checker.
      const rawReason: unknown = reason;
      // `timeout` was removed as a productive token — the worker now resolves
      // fallback correctly. A rolling deploy may still send it from an
      // outdated worker; the web tolerates unknown tokens (falls back to
      // 'emergency') so the UI never crashes.
      const reasonValid = reason === 'emergency' || reason === 'expired' || reason === 'dispute';
      if (!duelId) {
        // Structured log — discrete fields only, no payload spread
        // (project rule: "Never log WS payloads or auth tokens").
        wsLog('ws:invalid_force_cancelled_payload', { duelIdPresent: false, reasonValid });
        return state;
      }
      // Forward compatibility during rolling deploys: a NEWER worker may send
      // a reason token this build does not know. Dropping the message would
      // leave the player stuck on the duel screen — degrade to 'emergency'
      // and log the unknown token for observability.
      const effectiveReason = reasonValid
        ? (reason as 'emergency' | 'expired' | 'dispute')
        : 'emergency';
      if (!reasonValid) {
        wsLog('ws:unknown_force_cancelled_reason', {
          duelIdPresent: true,
          // Truncated and type-narrowed: the token is server-supplied, but a
          // bounded field keeps a rogue emitter from inflating log lines.
          reasonToken: typeof rawReason === 'string' ? rawReason.slice(0, 32) : typeof rawReason,
        });
      }
      return {
        ...state,
        activeDuelId: null,
        opponent: null,
        isOpponentBot: false,
        matchPhase: 'idle',
        duelResult: null,
        pendingGameStart: null,
        pendingPongGameStart: null,
        pongOpponentDisconnect: null,
        forceCancelledDuel: { duelId, reason: effectiveReason },
        commitRequired: null,
      };
    }
    case 'chess:game_start':
      // Phase + duelId guard (P4.4 R2, Sonnet R2-5): without this, a stale
      // chess:game_start from a previous duel could pre-populate the chess
      // board for the wrong duel during play-again or reconnect-replay.
      // Accept ONLY when the client is in `matched` for the same duelId
      // (the server only emits chess:game_start after match:found).
      if (state.matchPhase !== 'matched' || state.activeDuelId !== msg.payload.duelId) return state;
      return {
        ...state,
        pendingGameStart: {
          duelId: msg.payload.duelId,
          color: msg.payload.color,
          opponentAddress: msg.payload.opponentAddress,
          timeMs: msg.payload.timeMs,
        },
      };
    case 'pong:game_start':
      // Dual guard: same pattern as chess:game_start (P4.4 R2, Sonnet R2-5).
      if (state.matchPhase !== 'matched' || state.activeDuelId !== msg.payload.duelId) return state;
      return { ...state, pendingPongGameStart: msg.payload };
    case 'pong:opponent_disconnected':
      if (state.activeDuelId !== msg.payload.duelId) return state;
      // Store the wire payload verbatim — the countdown start instant is captured
      // in the view (PongDisconnectBanner), keeping this reducer pure.
      return { ...state, pongOpponentDisconnect: msg.payload };
    case 'pong:opponent_reconnected':
      if (state.activeDuelId !== msg.payload.duelId) return state;
      return { ...state, pongOpponentDisconnect: null };
    case 'pong:game_over':
      // Only clear pong UI state — matchPhase advances via duel:resolved.
      if (state.activeDuelId !== msg.payload.duelId) return state;
      return { ...state, pendingPongGameStart: null, pongOpponentDisconnect: null };
    default:
      return state;
  }
}
