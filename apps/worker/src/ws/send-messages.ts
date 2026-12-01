/**
 * Outbound WebSocket message helpers.
 *
 * Extracted from `handlers.ts`, which had crossed the 400-line cap for
 * production source. `handlers.ts` re-exports both functions, so the existing
 * importers are unaffected.
 */
import type { ErrorCode, ServerMessage } from '@cryptoduels/shared/types/message';
import { WsErrorCode, type WsErrorCodeValue } from '@cryptoduels/shared/types/ws-error-codes';
import { WebSocket } from 'ws';

/** Send a typed message to a WebSocket */
export function sendMessage(ws: WebSocket, payload: ServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

/**
 * Error-code mapping from internal ErrorCode strings to wire-format WsErrorCodeValue.
 * Keeps the internal ErrorCode enum unchanged while emitting standardized numeric codes.
 */
export const ERROR_CODE_MAP: Record<ErrorCode, WsErrorCodeValue> = {
  AUTH_FAILED: WsErrorCode.AUTH_FAILED,
  AUTH_EXPIRED: WsErrorCode.AUTH_EXPIRED,
  QUEUE_FULL: WsErrorCode.QUEUE_FULL,
  ALREADY_IN_QUEUE: WsErrorCode.ALREADY_IN_QUEUE,
  ALREADY_IN_DUEL: WsErrorCode.ALREADY_IN_DUEL,
  INVALID_TIER: WsErrorCode.INVALID_MESSAGE,
  INSUFFICIENT_BALANCE: WsErrorCode.INSUFFICIENT_BALANCE,
  RATE_LIMITED: WsErrorCode.RATE_LIMITED,
  CHOICE_TIMEOUT: WsErrorCode.CHOICE_TIMEOUT,
  CHOICE_INVALID: WsErrorCode.CHOICE_INVALID,
  ILLEGAL_MOVE: WsErrorCode.CHOICE_INVALID,
  NOT_YOUR_TURN: WsErrorCode.INVALID_MESSAGE,
  CHESS_GAME_NOT_FOUND: WsErrorCode.CHESS_GAME_NOT_FOUND,
  PONG_GAME_NOT_FOUND: WsErrorCode.PONG_GAME_NOT_FOUND,
  INVALID_JSON: WsErrorCode.PROTOCOL_ERROR,
  INVALID_MESSAGE: WsErrorCode.INVALID_MESSAGE,
  UNKNOWN_MESSAGE_TYPE: WsErrorCode.INVALID_MESSAGE,
  ALREADY_AUTHENTICATED: WsErrorCode.AUTH_FAILED,
  INTERNAL_ERROR: WsErrorCode.INTERNAL_ERROR,
  COOLDOWN_ACTIVE: WsErrorCode.COOLDOWN_ACTIVE,
  PAIRING_IN_PROGRESS: WsErrorCode.PAIRING_IN_PROGRESS,
  DUPLICATE_REQUEST_ID: WsErrorCode.INVALID_MESSAGE,
  // The client's address failed validation. 4002 (INVALID_MESSAGE) is the
  // accurate wire code — the SIWE message itself is invalid — and it is a code
  // the frontend already handles, so no shared-contract change is needed.
  INVALID_ADDRESS: WsErrorCode.INVALID_MESSAGE,
  // Settlement consensus (T2) — dedicated wire codes so the web (T4) can render
  // each rejection distinctly: "you already proposed" vs "already settled" vs
  // "not a skill duel".
  SETTLE_PROPOSAL_LOCKED: WsErrorCode.SETTLE_PROPOSAL_LOCKED,
  SETTLE_CONSENSUS_FINAL: WsErrorCode.SETTLE_CONSENSUS_FINAL,
  SETTLE_NOT_SKILL_DUEL: WsErrorCode.SETTLE_NOT_SKILL_DUEL,
  // Generic duel-not-found (settlement guard) — maps to the existing 4040 wire code.
  DUEL_NOT_FOUND: WsErrorCode.DUEL_NOT_FOUND,
  // Constitution #8 — single-use bot consent; a replayed accept is an error, never an injection.
  BOT_NO_PENDING_OFFER: WsErrorCode.BOT_NO_PENDING_OFFER,
};

/** Send an error message to a WebSocket — maps internal codes to wire-format WsErrorCodeValue. */
export function sendError(ws: WebSocket, code: ErrorCode): void {
  const wireCode = ERROR_CODE_MAP[code] ?? WsErrorCode.INTERNAL_ERROR;
  sendMessage(ws, { type: 'error', payload: { code: wireCode } });
}
