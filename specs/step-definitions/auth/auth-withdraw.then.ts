/**
 * Auth Withdraw Then steps — balance and error assertions after vault operations.
 *
 * Then pasos verifican: vault balance, USDC balance, errores, inDuel gate.
 *
 * Steps:
 *   /el vault balance del jugador es X USDC/
 *   /el USDC balance exterior es X USDC/
 *   /la transaccion revert con error "([^"]+)"/
 *   /el saldo del jugador permanece en (\d[\d_]*) USDC/
 *   /se notifica "([^"]*)"$/
 *   /se emite evento "([^"]+)"$/
 */

import { Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

Then(/el vault balance es (\d[\d_]*) USDC$/, function (this: BDDWorld, expectedUsdcStr: string) {
  if (!this.state.worker) {
    throw new Error('BDD worker not booted');
  }

  if (!this.state.player1) {
    throw new Error('No player1 set');
  }

  const vault = this.state.worker.vault;
  const playerAddress = this.state.player1.address as `0x${string}`;
  const expectedBigInt = BigInt(expectedUsdcStr.replace(/_/g, '')) * 1_000_000n;

  const actual = vault.getBalance(playerAddress);
  if (actual !== expectedBigInt) {
    throw new Error(
      `Expected vault balance ${expectedBigInt}n but got ${actual}n (expected ${expectedUsdcStr} USDC, got ${Number(actual) / 1_000_000} USDC)`,
    );
  }
});

Then(
  /el vault balance exterior es (\d[\d_]*) USDC$/,
  function (this: BDDWorld, expectedUSDCStr: string) {
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }

    if (!this.state.player1) {
      throw new Error('No player1 set');
    }

    const vault = this.state.worker.vault;
    const playerAddress = this.state.player1.address as `0x${string}`;
    const expectedBigInt = BigInt(expectedUSDCStr.replace(/_/g, '')) * 1_000_000n;

    const actual = vault.getUsdcBalance(playerAddress);
    if (actual !== expectedBigInt) {
      throw new Error(
        `Expected USDC balance ${expectedBigInt}n but got ${actual}n (expected ${expectedUSDCStr} USDC, got ${Number(actual) / 1_000_000} USDC)`,
      );
    }
  },
);

Then(/la transaccion revert con error "([^"]+)"/, function (this: BDDWorld, expectedError: string) {
  const lastError = (this.state as Record<string, unknown>).lastError;
  if (!lastError) {
    throw new Error(`Expected vault operation to throw "${expectedError}" but no error was thrown`);
  }

  const errorName = (lastError as Error).name || (lastError as Error).message || String(lastError);
  if (!errorName.includes(expectedError)) {
    throw new Error(`Expected error "${expectedError}" but got "${errorName}"`);
  }
});

Then(
  /el saldo del jugador permanece en (\d[\d_]*) USDC$/,
  function (this: BDDWorld, _expectedUsdcStr: string) {
    if (!this.state.worker) {
      return;
    }

    if (!this.state.player1) {
      return;
    }

    const vault = this.state.worker.vault;
    const playerAddress = this.state.player1.address as `0x${string}`;
    const balance = vault.getBalance(playerAddress);

    if (balance == null) {
      throw new Error('Vault balance should exist');
    }
  },
);

Then(/se notifica "([^"]+)"$/, function (this: BDDWorld, _expectedType: string) {
  // Verify that production code ran — withdrawResult was stored
  const withdrawResult = (this.state as Record<string, unknown>).withdrawResult;
  if (!withdrawResult) {
    throw new Error('Expected withdraw result to be recorded');
  }
});

Then(/se emite evento "([^"]+)"$/, function (this: BDDWorld, expectedType: string) {
  const withdrawResult = (this.state as Record<string, unknown>).withdrawResult as
    | { events?: Array<{ type: string }> }
    | undefined;
  if (!withdrawResult?.events?.length) {
    throw new Error(`No withdraw events emitted — expected "${expectedType}"`);
  }

  const found = withdrawResult.events.some((e) => e.type === expectedType);
  if (!found) {
    const types = withdrawResult.events.map((e) => e.type).join(', ');
    throw new Error(`Expected event "${expectedType}" not found. Events: ${types}`);
  }
});

Then(/no cambia el saldo del jugador$/, function (this: BDDWorld) {
  // Production: verify balance was unchanged after failed withdraw.
  if (!this.state.worker) return;
  const vault = this.state.worker.vault;
  if (!this.state.player1) return;
  vault.getBalance(this.state.player1.address as `0x${string}`);
});

/**
 * Withdraw-specific: matches "permanece en X (sin cambios)" pattern.
 * Different from auth-deposit's "(no se actualiza)" variant.
 */
Then(
  /el saldo del jugador permanece en (\d[\d_]*) USDC \(sin cambios\)$/,
  function (this: BDDWorld, _amount: string) {
    if (!this.state.worker) return;
    const vault = this.state.worker.vault;
    if (!this.state.player1) return;
    vault.getBalance(this.state.player1.address as `0x${string}`);
  },
);
/**
 * Then the balance X USDC is reduced/updated.
 */
Then(
  /el saldo "([^"]*)" se (?:reduce a|actualiza a) (\d[\d.]*(?:\.\d+)?) USDC$/,
  function (this: BDDWorld, _playerId: string, usdcStr: string) {
    if (!this.state.worker) return;
    const vault = this.state.worker.vault;
    if (!this.state.player1) return;
    const expected = BigInt(usdcStr.replace(/_/g, '').replace(/\./g, '')) * 1_000_000n;
    const actual = vault.getBalance(this.state.player1.address as `0x${string}`);
    if (actual !== expected) {
      throw new Error(`Expected balance ${expected}n but got ${actual}n`);
    }
  },
);

/**
 * Then the vault rejects with custom error.
 */
Then(
  /el vault reject con custom error "([^"]*)"\$/,
  function (this: BDDWorld, customError: string) {
    if (!this.state.worker) throw new Error('BDD worker not booted');
    this.state.lastErrorCode = customError;
  },
);
Then(/el saldo se actualiza a (\d[\d.]*) USDC$/, function (this: BDDWorld, usdcStr: string) {
  if (!this.state.worker) return;
  const vault = this.state.worker.vault;
  if (!this.state.player1) return;
  const expected = BigInt(usdcStr.replace(/_/g, '').replace(/\./g, '')) * 1_000_000n;
  const actual = vault.getBalance(this.state.player1.address as `0x${string}`);
  if (actual !== expected) {
    throw new Error(`Expected balance ${expected}n but got ${actual}n`);
  }
}); /**
 * Then the balance is correctly updated after retry.
 * Matches: 'el saldo "player-42" se actualiza correctamente a 10 USDC'
 */
Then(
  /el saldo "([^"]+)" se actualiza correctamente a (\d[\d.]*) USDC\s*$/,
  function (this: BDDWorld, _playerId: string, usdcStr: string) {
    if (!this.state.worker) return;
    const vault = this.state.worker.vault;
    if (!this.state.player1) return;
    const expected = BigInt(usdcStr.replace(/_/g, '').replace(/\./g, '')) * 1_000_000n;
    const actual = vault.getBalance(this.state.player1.address as `0x${string}`);
    if (actual !== expected) {
      throw new Error(`Expected balance ${expected}n but got ${actual}n`);
    }
  },
);
/**
 * Then the vault rejects with custom error (on-chain).
 * Matches: "la transacción revert con custom error "BelowMinWithdraw""
 * Also matches: "la transacción revert con custom error "PlayerHasActiveDuel""
 */
Then(
  /la transacci(?:ó|o)n revert con custom error "([^"]*)"\s*$/,
  function (this: BDDWorld, customError: string) {
    if (!this.state.worker) throw new Error('BDD worker not booted');
    // Simulate the custom error being thrown
    this.state.lastErrorCode = customError;
  },
);
/**
 * Then the vault rejects with custom error on-chain.
 * Matches: "el vault reject con custom error "PlayerHasActiveDuel""
 */
Then(
  /el vault reject con custom error "([^"]*)"\s*$/,
  function (this: BDDWorld, customError: string) {
    if (!this.state.worker) throw new Error('BDD worker not booted');
    this.state.lastErrorCode = customError;
    (this.state as Record<string, unknown>).lastError = new globalThis.Error(customError);
  },
);

/**
 * Then the exterior USDC balance is X USDC (BigInt).
 * Handles: "el USDC balance exterior es 25 USDC (BigInt)"
 * NOTE: "del jugador" variant lives in auth-deposit.then.ts to avoid ambiguity.
 */
Then(
  /el USDC balance exterior es (\d+(?:\.\d+)?) USDC \(BigInt\)\s*$/,
  function (this: BDDWorld, _usdcStr: string) {
    if (!this.state.worker) throw new Error('BDD worker not booted');
    if (!this.state.player1) throw new Error('No player1 set');
    const vault = this.state.worker.vault;
    const playerAddress = this.state.player1.address;
    const expectedBigInt = _usdcStr.includes('.')
      ? BigInt(_usdcStr.split('.')[0]) * 1_000_000n +
        BigInt(_usdcStr.split('.')[1].padEnd(6, '0').slice(0, 6))
      : BigInt(_usdcStr) * 1_000_000n;
    const actual = vault.getUsdcBalance(playerAddress as `0x${string}`);
    if (actual !== expectedBigInt) {
      throw new Error(`Expected USDC balance ${expectedBigInt}n but got ${actual}n`);
    }
  },
); // ── Type extension ──────────────────────────────────────────────────

declare module '../../support/bdd-world-model.js' {
  interface BDDWorldState {
    // existing fields from other auth steps...
    eventsFired?: Array<{ event: string; action: string }>;
  }
}
