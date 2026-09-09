# WebSocket Security Checklist — Code Review

Use during PR review of any file in `apps/worker/` touching WS connection handling, auth, or message routing.

## Connection Setup

- [ ] `verifyClient` callback present and validates `origin` against explicit allow-list
- [ ] `maxPayload` set to `64 * 1024` (64KB) — never unlimited
- [ ] `perMessageDeflate: false` in production (prevents CRIME attack)
- [ ] Server only accessible via `wss://` (TLS) — unencrypted WebSocket connections rejected or redirected

## Authentication (SIWE)

- [ ] Nonce generated server-side with `siwe.generateNonce()` — never from client
- [ ] Nonce stored in server-side session state before signing starts
- [ ] Nonce verified against session on `verify` call: `SIWEObject.verify({ nonce: req.session.nonce })`
- [ ] Nonce invalidated after successful verify (single-use)
- [ ] Nonce invalidated on disconnect/logout (no replay window)
- [ ] SIWE message fields validated on verify:
  - `message.domain === process.env.EXPECTED_DOMAIN`
  - `message.chainId === 2020 || 202601`
  - `message.uri` matches expected origin
  - `message.expirationTime` is present and not expired

## Rate Limiting

- [ ] Per-connection message rate limit implemented (baseline: 100/min)
- [ ] Per-(playerId, messageType) limits for sensitive operations:
  - `JOIN_MATCH`: ≤5/min
  - `CANCEL_DUEL`: ≤3/min
- [ ] Rate limit violation: connection closed with code 1008, structured log emitted
- [ ] Per-IP connection count tracked; excessive connections trigger CAPTCHA or block

## Message Validation

- [ ] All incoming messages validated against JSON schema (Zod or equivalent)
- [ ] Unknown message types rejected with structured error (not silently ignored)
- [ ] Message `timestamp` present and within ±30s window (replay protection)
- [ ] `requestId` (UUID) present on state-mutating messages (idempotency)

## Session Security

- [ ] Session cookies use `SameSite=Strict` or `Lax`, `Secure`, `httpOnly`
- [ ] No session tokens in `localStorage` or URL query params
- [ ] Long-lived connections re-authenticate when `expirationTime` elapses

## Game State Integrity

- [ ] Client can only send intent messages (JOIN, CANCEL), never outcome messages
- [ ] Worker enforces state machine: out-of-sequence messages rejected with error code
- [ ] Opponent wallet address NOT sent to client before match confirmation
- [ ] Game outcomes only accepted from on-chain VRF event listener, never from WS

## Logging

- [ ] Connect/disconnect logged: `{ action, playerId, ip, origin, timestamp }`
- [ ] Auth events logged: `{ action: 'siwe_verify', playerId, success, timestamp }`
- [ ] Rate limit violations logged: `{ action: 'rate_limit_exceeded', playerId, messageType }`
- [ ] No message payloads, tokens, signatures, or nonces in logs

## Transport

- [ ] Idle timeout set (connections inactive >5min auto-closed)
- [ ] Heartbeat ping/pong at 30s interval with dead-connection cleanup
- [ ] Graceful shutdown: drain active connections before process exit
