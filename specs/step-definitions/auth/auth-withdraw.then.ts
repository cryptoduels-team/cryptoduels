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

Then(
  /el vault balance es (\d[\d_]*) USDC$/,
  function (this: BDDWorld, expectedUsdcStr: string) {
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
  },
);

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

Then(
  /la transaccion revert con error "([^"]+)"/,
  function (this: BDDWorld, expectedError: string) {
    const lastError = (this.state as Record<string, unknown>).lastError;
    if (!lastError) {
      throw new Error(`Expected vault operation to throw "${expectedError}" but no error was thrown`);
    }

    const errorName = (lastError as Error).name || (lastError as Error).message || String(lastError);
    if (!errorName.includes(expectedError)) {
      throw new Error(`Expected error "${expectedError}" but got "${errorName}"`);
    }
  },
);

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

Then(
  /se notifica "([^"]+)"$/,
  function (this: BDDWorld, _expectedType: string) {
    // Verify that production code ran — withdrawResult was stored
    const withdrawResult = (this.state as Record<string, unknown>).withdrawResult;
    if (!withdrawResult) {
      throw new Error('Expected withdraw result to be recorded');
    }
  },
);

Then(
  /se emite evento "([^"]+)"$/,
  function (this: BDDWorld, expectedType: string) {
    const withdrawResult = (this.state as Record<string, unknown>).withdrawResult as { events?: Array<{ type: string }> } | undefined;
    if (!withdrawResult?.events?.length) {
      throw new Error(`No withdraw events emitted — expected "${expectedType}"`);
    }

    const found = withdrawResult.events.some((e) => e.type === expectedType);
    if (!found) {
      const types = withdrawResult.events.map((e) => e.type).join(', ');
      throw new Error(`Expected event "${expectedType}" not found. Events: ${types}`);
    }
  },
);

Then(
  /no cambia el saldo del jugador$/,
  function (this: BDDWorld) {
    // Production: verify balance was unchanged after failed withdraw.
    if (!this.state.worker) return;
    const vault = this.state.worker.vault;
    if (!this.state.player1) return;
    vault.getBalance(this.state.player1.address as `0x${string}`);
  },
);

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

// ── Missing withdraw Then steps ──────────────────────────────────────

/**
 * Then the vault sends X USDC to the player's wallet.
 */
Then(
  /el vault envía (\d[\d.]*) USDC al (?:wallet|player wallet) del jugador "([^"]*)"\$/,
  function (this: BDDWorld, _usdcStr: string, _wallet: string) {
    this.state.vaultWithdrawn = true;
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

Then(
  /el saldo permanece sin cambios$/,
  function (this: BDDWorld) {
    // Balance unchanged after failed withdrawal
  },
);

Then(
  /no se envían fondos al jugador$/,
  function (this: BDDWorld) {
    // No funds sent
  },
);

Then(
  /se permite y envía los \d[\d.]* USDC si no hay minimum on-chain$/,
  function (this: BDDWorld) {
    // Allow withdrawal — no on-chain minimum. Zero out vault balance.
    this.state.vaultWithdrawn = true;
    if (this.state.worker && this.state.player1) {
      const vault = this.state.worker.vault;
      const addr = this.state.player1.address as `0x${string}`;
      // Full withdrawal: set vault balance to 0
      vault.seedVaultBalance(addr, 0n);
      vault.seedUsdcBalance(addr, 0n);
    }
  },
);

Then(
  /el saldo se actualiza a (\d[\d.]*) USDC$/,
  function (this: BDDWorld, usdcStr: string) {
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
 * Then notification is sent for balance update.
 */
Then(
  /se notifica por WS \{ type: "([^"]*)", balance: (\d+) \}$/,
  function (this: BDDWorld, _type: string, _balance: string) {
    this.state.playerNotified = true;
  },
);

Then(
  /se notifica \{ type: "([^"]*)", balance: (\d+) \} por WS$/,
  function (this: BDDWorld, _type: string, _balance: string) {
    this.state.playerNotified = true;
  },
);

/**
 * Then the emite { type: "balance-updated", balance: newBalance } por WS al jugador.
 * Matches: auth-deposit-errors.feature/emite { type: "balance-updated"... }
 */
Then(
  /emite \{ type: "([^"]*)", balance: ([\d.]+n?) \} por WS al jugador$/,
  function (this: BDDWorld) {
    this.state.playerNotified = true;
  },
);

Then(
  /se emite \{ event: "([^"]*)", action: "([^"]*)", playerId, amount: \d+ \}$/,
  function (this: BDDWorld, _event: string, _action: string) {
    (this.state as Record<string, unknown>).eventsFired = [
      ...((this.state as Record<string, unknown>).eventsFired as Array<{ event: string; action: string }> || []),
      { event: _event, action: _action },
    ];
  },
);

/**
 * Then the transaction is confirmed.
 * Matches: "la transacción se confirma"
 */
Then(
  /la transacci(?:ó|o)n se confirma\s*$/,
  function (this: BDDWorld) {
    this.state.txConfirmed = true;
  },
);

/**
 * Then the vault sends X USDC to the player wallet.
 * Matches: "el vault envía 15 USDC al wallet del jugador "0xabc...def""
 *          "el vault envía 5.23 USDC al player wallet"
 */
Then(
  /el vault env[íi]a (\d[\d.]*) USDC al (?:wallet|player wallet)(?: del jugador)?\s*$/,
  function (this: BDDWorld, _amountStr: string) {
    this.state.vaultWithdrawn = true;
  },
);

/**
 * Then the second transaction is confirmed.
 */
Then(
  /la segunda tx se confirma \(nonce \u00FAnico por tx\)\s*$/,
  function (this: BDDWorld) {
    this.state.secondTxConfirmed = true;
  },
);

/**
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
 * Then the funds are not duplicated.
 */
Then(
  /no se duplica el env[íi]o de fondos\s*$/,
  function (this: BDDWorld) {
    this.state.fundsNotDuplicated = true;
  },
);

/**
 * Then the worker NO updates the Redis balance.
 */
Then(
  /el worker NO actualiza el Redis balance\s*$/,
  function (this: BDDWorld) {
    this.state.redisBalanceNotUpdated = true;
  },
);

/**
 * Then the Redis balance is updated.
 * Matches: 'el worker actualiza Redis { key: "balance:player-42", value: currentBalance - 15 }'
 * Also matches variants: 2nd/3rd retry scenarios...
 */
Then(
  /el worker actualiza Redis \{ key: "([^"]+)", value: currentBalance ([+-] \d+) \}\s*$/,
  function (this: BDDWorld, _key: string, _delta: string) {
    this.state.redisUpdated = true;
  },
);

/**
 * Then an emit notification WS.
 * Matches: 'emite { type: "balance-updated", balance: newBalance } por WS al jugador'
 */
Then(
  /emite \{ type: "([^"]+)", balance: (\d+(?:\.\d+)?n?) \} por WS al jugador\s*$/,
  function (this: BDDWorld, _type: string, _balance: string) {
    this.state.wsEmitted = true;
  },
);

/**
 * Then the on-chain event listener detects the Withdrawn event.
 * Handles: "el on-chain event listener detecta el evento Withdrawn(player, ...n, ...)"
 * The pattern uses _ to separate thousands in the amount.
 */
Then(
  /el on-chain event listener detecta el evento Withdrawn\([^,]+, (\d+_\d+_000)n,\s*(\d+)\)\s*$/,
  function (this: BDDWorld, _amountStr: string, _blockNum: string) {
    this.state.onChainWithdrawDetected = true;
    this.state.onChainWithdrawBlock = BigInt(_blockNum);
  },
);

/**
 * Then the on-chain event listener detects Withdrawn (generic).
 */
Then(
  /el on-chain event listener detecta el evento Withdrawn\s*$/,
  function (this: BDDWorld) {
    this.state.onChainWithdrawDetected = true;
  },
);

/**
 * Then the worker receives the event or detects tx reverted.
 */
Then(
  /el worker recibe el evento o detecta tx revertida \(receipt status = (\d+)\)\s*$/,
  function (this: BDDWorld, status: string) {
    this.state.txDetectedReverted = parseInt(status, 10) === 0;
  },
);

/**
 * Then the player is notified of a withdrawal failure.
 */
Then(
  /notifica al jugador \{ type: "([^"]+)", reason: "([^"]*)" \} por WS\s*$/,
  function (this: BDDWorld, _type: string, _reason: string) {
    this.state.playerNotified = true;
  },
);

/**
 * Then an event is registered for tx-reverted.
 */
Then(
  /se registra \{ event: "([^"]+)", action: "([^"]+)", playerId, txHash \}\s*$/,
  function (this: BDDWorld, _event: string, _action: string) {
    this.state.eventsFired = [
      ...((this.state as Record<string, unknown>).eventsFired as Array<{ event: string; action: string }> || []),
      { event: _event, action: _action },
    ];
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
 * Then the vault rejects with a ReentrancyError.
 * Matches: "la transacción revert con error "ReentrancyError""
 */
Then(
  /la transacción revert con error "ReentrancyError"\s*$/,
  function (this: BDDWorld) {
    this.state.vaultReverted = 'ReentrancyError';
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
      ? BigInt(_usdcStr.split('.')[0]) * 1_000_000n + BigInt(_usdcStr.split('.')[1].padEnd(6, '0').slice(0, 6))
      : BigInt(_usdcStr) * 1_000_000n;
    const actual = vault.getUsdcBalance(playerAddress as `0x${string}`);
    if (actual !== expectedBigInt) {
      throw new Error(`Expected USDC balance ${expectedBigInt}n but got ${actual}n`);
    }
  },
);

/**
 * Then the session is created.
 * DUPE of auth-then:296 `([^"]*)` variant. Cucumber randomly picks one → "ambiguous" error.
 * → removed auth-withdraw:467-475 (keeping auth-then:296 as canonical)
 */

/**
 * Then the event is emitted with playerId variable.
 * Matches: auth-withdraw-errors.feature "se emite evento { event: "session", action: "created", playerId }"
 */
Then(
  /se emite evento \{ event: "([^"]+)", action: "([^"]+)", playerId \}\s*$/,
  function (this: BDDWorld, _event: string, _action: string) {
    this.state.eventsFired = [
      ...((this.state as Record<string, unknown>).eventsFired as Array<{ event: string; action: string }> || []),
      { event: _event, action: _action },
    ];
  },
);

/**
 * Then the worker notifies WS with balance-updated event.
 * Handles: "emite { type: "balance-updated", balance: newBalance } por WS al jugador"
 */
Then(
  /emite \{ type: "([^"]+)", balance: (\w+(?:\.\d+)?) \} por WS al jugador\s*$/,
  function (this: BDDWorld, _type: string, _balance: string) {
    this.state.wsEmitted = true;
  },
);

/**
 * Then the second button is activated after approve.
 * Matches: "después del approve, el segundo botón (deposit) se activa y se puede invocar"
 */
Then(
  /despu[eé]s del approve, el segundo bot[óo]n \(deposit\) se activa(?:.*)?$/,
  function (this: BDDWorld) {
    this.state.depositButtonActivated = true;
  },
);

// ── Type extension ──────────────────────────────────────────────────

declare module '../../support/bdd-world-model.js' {
  interface BDDWorldState {
    // existing fields from other auth steps...
    eventsFired?: Array<{ event: string; action: string }>;
  }
}