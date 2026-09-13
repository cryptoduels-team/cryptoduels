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
Then(/la sesion deberia estar activa$/, function (this: { state: Record<string, unknown> }) {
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
});

/** Assert that an auth token was created. */
Then(/el token deberia crearse$/, function (this: { state: Record<string, unknown> }) {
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
});

/** Assert that the nonce was invalidated (single-use). */
Then(/el nonce deberia invalidarse$/, async function (this: { state: Record<string, unknown> }) {
  const helper = (this.state as Record<string, unknown>).bddAuthHelper;
  if (!helper) {
    throw new Error('bddAuthHelper no disponible — run @auth-siwe Before hook first');
  }

  const s = this.state as Record<string, unknown>;

  // Production: verify the nonce was consumed via the real NonceManager
  const nonceManager = (helper as Record<string, unknown>).nonceManager as {
    consume: (n: string) => Promise<string | null>;
  };
  if (s.nonceGenerated) {
    const result = await nonceManager.consume(s.nonceGenerated as string);
    if (result !== null) {
      throw new Error(
        `Nonce used more than once — consume returned '${result}' (should be null after consumption)`,
      );
    }
  }
});

/** Assert that an origin was blocked. */
Then(/el origin deberia bloquearse$/, function (this: { state: Record<string, unknown> }) {
  const s = this.state as Record<string, unknown>;
  // Production: lastErrorCode should indicate the blocking
  if (!s.lastErrorCode) {
    throw new Error('Expected origin to be blocked (lastErrorCode required)');
  }
});

/** Assert that the Waypoint JWT is valid. */
Then(/el JWT de Waypoint deberia ser valido$/, function (this: { state: Record<string, unknown> }) {
  const s = this.state as Record<string, unknown>;
  // Production: JWT must be set and session must be active
  if (!s.jwtToken) {
    throw new Error('Expected a valid JWT for Waypoint authentication');
  }
  if (!s.sessionActive) {
    throw new Error('Expected an active session for Waypoint authentication');
  }
});

/** Assert vault balance equals expected USDC (BigInt variant). */
Then(
  /el vault balance es (\d+) USDC \(BigInt\)\s*$/,
  function (this: { state: Record<string, unknown> }, _usdcStr: string) {
    if (!this.state.worker) throw new Error('BDD worker not booted');
    if (!this.state.player1) throw new Error('No player1 set');
    const vault = this.state.worker.vault;
    const addr = this.state.player1.address as `0x${string}`;
    const expected = BigInt(_usdcStr) * 1_000_000n;
    const actual = vault.getBalance(addr);
    if (actual !== expected) {
      throw new Error(
        `Expected vault balance ${expected}n but got ${actual}n (expected ${_usdcStr} USDC, got ${Number(actual) / 1_000_000} USDC)`,
      );
    }
  },
);

/** Assert vault balance is zero. */
Then(/el vault balance es 0\s*$/, function (this: { state: Record<string, unknown> }) {
  if (!this.state.worker) throw new Error('BDD worker not booted');
  if (!this.state.player1) throw new Error('No player1 set');
  const vault = this.state.worker.vault;
  const addr = this.state.player1.address as `0x${string}`;
  const actual = vault.getBalance(addr);
  if (actual !== 0n) {
    throw new Error(`Expected vault balance 0n but got ${actual}n`);
  }
});

/** Assert vault balance equals an exact raw value. */
Then(
  /el vault balance reflects exactly (\d+)\s*$/,
  function (this: { state: Record<string, unknown> }, _amount: string) {
    if (!this.state.worker) throw new Error('BDD worker not booted');
    if (!this.state.player1) throw new Error('No player1 set');
    const vault = this.state.worker.vault;
    const addr = this.state.player1.address as `0x${string}`;
    const expected = BigInt(_amount);
    const actual = vault.getBalance(addr);
    if (actual !== expected) {
      throw new Error(`Expected vault balance ${expected}n but got ${actual}n`);
    }
  },
);
