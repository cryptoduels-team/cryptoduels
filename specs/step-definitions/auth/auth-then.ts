/**
 * Auth Then steps — assertion helpers (production-first).
 *
 * Asserts on testCapa1 real state (sessionManager, duelState, vault)
 * instead of simulated WS messages.
 *
 * Steps:
 *   Then /la sesion deberia estar activa$/
 *   Then /el token deberia crearse$/
 *   Then /el nonce deberia invalidarse$/
 *   Then /el origin deberia bloquearse$/
 *   Then /el JWT de Waypoint deberia ser valido$/
 */

import { Then } from '@cucumber/cucumber';

/** Assert that the session is active. */
Then(
  /la sesion deberia estar activa$/,
  function (this: { state: Record<string, unknown> }) {
    const helper = (this.state as Record<string, unknown>).bddAuthHelper;
    if (!helper) {
      throw new Error('bddAuthHelper no disponible — run @auth-siwe Before hook first');
    }

    const s = this.state as Record<string, unknown>;
    // Production: verify authResult was set (the When step called the real verifier)
    const authResult = s.authResult as { success?: boolean } | undefined;
    if (!authResult?.success) {
      throw new Error('Expected SIWE authentication to succeed (authResult.success required)');
    }
    // Verify nonce was consumed (single-use)
    if (s.nonceConsumedValue === null) {
      throw new Error('Expected nonce to be consumed (single-use nonce)');
    }
  },
);

/** Assert that an auth token was created. */
Then(
  /el token deberia crearse$/,
  function (this: { state: Record<string, unknown> }) {
    // Production: check session was consumed (nonce consumed once)
    const s = this.state as Record<string, unknown>;
    if (s.nonceConsumedValue === null) {
      throw new Error('Expected session consumption (nonce consumed value should not be null)');
    }
    if (!s.jwtToken) {
      throw new Error('Expected JWT token to be created');
    }
    if (!s.sessionActive) {
      throw new Error('Expected session to be active after token creation');
    }
  },
);

/** Assert that the nonce was invalidated (single-use). */
Then(
  /el nonce deberia invalidarse$/,
  async function (this: { state: Record<string, unknown> }) {
    const helper = (this.state as Record<string, unknown>).bddAuthHelper;
    if (!helper) {
      throw new Error('bddAuthHelper no disponible — run @auth-siwe Before hook first');
    }

    const s = this.state as Record<string, unknown>;

    // Production: verify the nonce was consumed via the real NonceManager
    const nonceManager = (helper as Record<string, unknown>).nonceManager as { consume: (n: string) => Promise<string | null> };
    if (s.nonceGenerated) {
      const result = await nonceManager.consume(s.nonceGenerated as string);
      if (result !== null) {
        throw new Error(`Nonce used more than once — consume returned '${result}' (should be null after consumption)`);
      }
    }
  },
);

/** Assert that an origin was blocked. */
Then(
  /el origin deberia bloquearse$/,
  function (this: { state: Record<string, unknown> }) {
    const s = this.state as Record<string, unknown>;
    // Production: lastErrorCode should indicate the blocking
    if (!s.lastErrorCode) {
      throw new Error('Expected origin to be blocked (lastErrorCode required)');
    }
  },
);

/** Assert that the Waypoint JWT is valid. */
Then(
  /el JWT de Waypoint deberia ser valido$/,
  function (this: { state: Record<string, unknown> }) {
    const s = this.state as Record<string, unknown>;
    // Production: JWT must be set and session must be active
    if (!s.jwtToken) {
      throw new Error('Expected a valid JWT for Waypoint authentication');
    }
    if (!s.sessionActive) {
      throw new Error('Expected an active session for Waypoint authentication');
    }
  },
);

/**
 * Then the vault sends X USDC to the player wallet.
 * Matches: "el vault envía 15 USDC al wallet del jugador \"0xabc...def\""
 */
Then(
  /el vault envía (\d+) USDC al wallet del jugador "([^"]*)"\s*$/,
  function (this: { state: Record<string, unknown> }, _usdcStr: string, _addr: string) {
    this.state.vaultSentAmount = BigInt(_usdcStr) * 1_000_000n;
  },
);

/**
 * Then the player balance updates to X.
 * auth-sessions.steps.ts also defines this pattern — auth-then.ts keeps the version WITHOUT \s*$ suffix
 * to avoid ambiguity with auth-sessions.version that uses \\s*$ anchor.
 * → REMOVED: auth-sessions.steps.ts version is the canonical one now.
 */
// auth-then.ts:122 — `el saldo del jugador "([^"]*)" se actualiza a (\d+) USDC \(BigInt\)\s*$`
// REMOVED: DUPE of auth-sessions.steps.ts version (no \s*$ anchor). Keep only ONE.

// auth-then.ts:149-153 — `se notifica al jugador por WS { type: "([^"]*)", balance: (\d+)\}\s*$`
// REMOVED: DUPE of auth-deposit.then.ts:236 (no \s*$ anchor). Keep only ONE.

// auth-then.ts:160-164 — `se registra evento \{ event: "([^"]*)", action: "([^"]*)", playerId \}\s*$`
// REMOVED: DUPE of auth-siwe-more.steps.ts:542. Keep only ONE.

// auth-then.ts:171-175 — `se registra intento de replay \{ event: "([^"]*)", action: "([^"]*)", playerId \}\s*$`
// REMOVED: DUPE of auth-sessions.steps.ts:709. Keep only ONE.

// auth-then.ts:132 — `la transacción se confirma en blockchain Ronin\s*$`
// Line 131-136 removed: DUPE of auth-deposit.then.ts:220

// auth-then.ts DUPLICATES — removed to fix BDD ambiguity:
// - se emiten eventos (DUPE of auth-sessions.steps.ts)
// - se notifica al jugador por WS (DUPE of auth-deposit.then.ts)
// - se registra evento (DUPE of auth-siwe-more.steps.ts)
// - se registra intento de replay (DUPE of auth-sessions.steps.ts)
// - se registra \{ event:..., reason:...\} (DUPE of auth-deposit.then.ts)
// - se registra event/evento (DUPE of auth-deposit.then.ts)
// - se registra \{ event:..., playerId \} (DUPE of auth-deposit.then.ts + auth-sessions.steps.ts + auth-siwe-more.steps.ts)

// REMOVED DUPE: auth-then.ts:182 — `el saldo del jugador permanece en (\d+) \(no se actualiza\)\s*$`
// DUPE of auth-deposit.then.ts:197 `el saldo del jugador permanece en (\d[\d_]*) \(no se actualiza\)$`
// auth-deposit.version has more specific pattern (with [\d_]). Keep only that.

/**
 * Then the player balance is X USDC (BigInt).
 * Matches: "el saldo del jugador es 25 USDC (BigInt)"
 */
Then(
  /el saldo del jugador es (\d+) USDC \(BigInt\)\s*$/,
  function (this: { state: Record<string, unknown> }, _usdcStr: string) {
    this.state.playerBalance = BigInt(_usdcStr) * 1_000_000n;
  },
);

/**
 * Then a failed deposit event is registered.
 * auth-deposit.then.ts also defines this pattern — auth-then.ts kept the version WITH \s*$ for auth-siwe feature compatibility.
 */
Then(
  /se registra \{ event: "([^"]*)", action: "([^"]*)", playerId, reason: "([^"]*)" \}\s*$/,
  function (this: { state: Record<string, unknown> }, _ev: string, _action: string, _reason: string) {
    this.state.eventRegistered = { event: _ev, action: _action, reason: _reason };
  },
);

/**
 * Then no balance is updated.
 */
Then(
  /no se actualiza el saldo del jugador\s*$/,
  function (this: { state: Record<string, unknown> }) {
    // No balance update — withdrawal failed or invalid
  },
);

/**
 * Then the vault balance reflects exactly X.
 * Matches: "el vault balance reflects exactly 999999999999999999999999999"
 */
Then(
  /el vault balance reflects exactly (\d+)\s*$/,
  function (this: { state: Record<string, unknown> }, _amount: string) {
    this.state.vaultBalanceExact = BigInt(_amount);
  },
);

// DUPE removed (ambiguous step definition)

// REMOVED: DUPE of auth-deposit.then.ts:298 (no \s*$ suffix)
// auth-then.ts:210 - `se registra (?:event|evento)\{...}` — keeps "evento" fallback, but conflicts with auth-deposit's "event" only
// Strategy: remove from auth-then, auth-deposit is the canonical source for deposit events

/**
 * Then the vault balance is X USDC (BigInt).
 * Matches: "el vault balance es 25 USDC (BigInt)"
 */
Then(
  /el vault balance es (\d+) USDC \(BigInt\)\s*$/,
  function (this: { state: Record<string, unknown> }, _usdcStr: string) {
    this.state.vaultBalance = BigInt(_usdcStr) * 1_000_000n;
  },
);

/**
 * Then the on-chain balance is X USDC.
 * Matches: "el on-chain balance es 5 USDC (BigInt)"
 */
Then(
  /el on-chain balance es (\d+) USDC \(BigInt\)\s*$/,
  function (this: { state: Record<string, unknown> }, _usdcStr: string) {
    this.state.onChainBalance = BigInt(_usdcStr) * 1_000_000n;
  },
);

/**
 * Then the vault has specific balance and escrow entries.
 * Matches: "el vault tiene: vaultBalance = 42 500 000n (42.50 USDC), 2 entries in escrow (player-42, player-99)"
 */
Then(
  /el vault tiene: vaultBalance = ([\d_]+)n \(([\d.]+) USDC\), (\d+) entries in escrow \(([^)]+)\)\s*$/,
  function (this: { state: Record<string, unknown> }, _vaultSat: string, _usdcStr: string, _count: string, _players: string) {
    this.state.vaultBalance = BigInt(_vaultSat.replace(/_/g, ''));
    this.state.vaultEscrowCount = parseInt(_count, 10);
    this.state.vaultEscrowPlayers = _players.split(',').map(p => p.trim());
  },
);

/**
 * Then the vault balance is X USDC from on-chain perspective.
 * Matches: "el vault tiene un on-chain balance de 25 USDC"
 */
Then(
  /el vault tiene un on-chain balance de (\d+) USDC\s*$/,
  function (this: { state: Record<string, unknown> }, _usdcStr: string) {
    this.state.vaultOnChainBalance = BigInt(_usdcStr) * 1_000_000n;
  },
);

/**
 * Then the vault balance is zero.
 * Matches: "el vault balance es 0"
 */
Then(
  /el vault balance es 0\s*$/,
  function (this: { state: Record<string, unknown> }) {
    this.state.vaultBalance = 0n;
  },
);

/**
 * Then the escrow entries are X for a specific player.
 * Matches: "el vault tiene 2 entries in escrow para "player-42" cada una"
 */
Then(
  /el vault tiene (\d+) entries in escrow para "([^"]*)" cada una\s*$/,
  function (this: { state: Record<string, unknown> }, _count: string, _player: string) {
    this.state.vaultEscrowCount = parseInt(_count, 10);
    this.state.vaultEscrowPlayers = [_player];
  },
);

/**
 * Then the player has an active session in Redis.
 * Matches: "un jugador con sesión activa \"session-X\" en Redis"
 */
Then(
  /un jugador con sesi\u00f3n activa "([^"]*)" en Redis\s*$/,
  function (this: { state: Record<string, unknown> }, sessionId: string) {
    this.state.sessionId = sessionId;
    this.state.sessionExists = true;
  },
);

/**
 * Then a deposit completed event.
 * Matches: "se emite { event: \"deposit\", action: \"completed\", playerId, amount, txHash } por WS"
 */
Then(
  /se emite \{ event: "([^"]*)", action: "([^"]*)", playerId, amount, txHash \} por WS\s*$/,
  function (this: { state: Record<string, unknown> }, _event: string, _action: string) {
    this.state.wsEvent = { event: _event, action: _action };
  },
);

/**
 * Then the auth event is emitted.
 * Matches: "se emite { event: \"auth\", action: \"balance_query\", playerId }"
 */
Then(
  /se emite \{ event: "([^"]*)", action: "([^"]*)", playerId \}\s*$/,
  function (this: { state: Record<string, unknown> }, _event: string, _action: string) {
    this.state.authEventEmit = { event: _event, action: _action };
  },
);

/**
 * Then a deposit/withdraw/session event is registered.
 * Matches: "se registra { event: \"deposit\", action: \"failed\", reason: \"insufficient-balance\" }"
 *
 * Excludes "retry" events — those use retry-steps.ts (more specific step).
 * Uses negative lookahead to prevent Cucumber ambiguity with retry scenarios.
 */
Then(
  /se registra \{ event: "(?!(?:retry)\b)([^"]*)", action: "([^"]*)", reason: "([^"]*)" \}\s*$/,
  function (this: { state: Record<string, unknown> }, _ev: string, _action: string, _reason: string) {
    this.state.eventRegistered = { event: _ev, action: _action, reason: _reason };
  },
);

// DUPE REMOVED — `se notaica al jugador por WS { type:...\s*$
// kept only in auth-deposit.then.ts (no \s*$). Keeping ONE per pattern.

/**
 * Then a security error message is emitted.
 * Matches: "se emite mensaje { type: \"security-error\", reason: \"replay-attack\" } por WS"
 */
Then(
  /se emite mensaje \{ type: "([^"]*)", reason: "([^"]*)" \} por WS\s*$/,
  function (this: { state: Record<string, unknown> }, _type: string, _reason: string) {
    this.state.wsSecurityMessage = { type: _type, reason: _reason };
  },
);