/**
 * Auth Withdraw When steps — withdraw operation calls production code.
 *
 * Cada When paso llama al TestableVault real: vault.withdraw().
 *
 * Steps:
 *   /el jugador retira X USDC via vault\.withdraw\(Xn\)/
 *   /el jugador intenta retirar (\d[\d_]*) USDC$/
 */

import { When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

When(
  /el jugador retira (\d[\d_]*) USDC via vault\.withdraw\((\d[\d_]*)n\)/,
  async function (this: BDDWorld, _amountUsdc: string, amountSatoshis: string) {
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }

    if (!this.state.player1) {
      throw new Error('No player1 set');
    }

    const vault = this.state.worker.vault;
    const playerAddress = this.state.player1.address as `0x${string}`;
    const amountBigInt = BigInt(amountSatoshis.replace(/_/g, ''));

    // Production call: TestableVault.withdraw() mirrors Solidity withdraw()
    try {
      const result = await vault.withdraw(amountBigInt, playerAddress);
      (this.state as Record<string, unknown>).withdrawResult = result;
    } catch (error) {
      (this.state as Record<string, unknown>).lastError = error;
    }
  },
);

When(
  /el jugador intenta retirar (\d[\d_]*) USDC$/,
  async function (this: BDDWorld, amountUsdcStr: string) {
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }

    if (!this.state.player1) {
      throw new Error('No player1 set');
    }

    const vault = this.state.worker.vault;
    const playerAddress = this.state.player1.address as `0x${string}`;
    const amountBigInt = BigInt(amountUsdcStr.replace(/_/g, '')) * 1_000_000n;

    // Production call: TestableVault.withdraw() mirrors Solidity withdraw()
    try {
      const result = await vault.withdraw(amountBigInt, playerAddress);
      (this.state as Record<string, unknown>).withdrawResult = result;
    } catch (error) {
      (this.state as Record<string, unknown>).lastError = error;
    }
  },
);

When(
  /el jugador invoca vault\.withdraw\(([\d_]+)n\)/,
  async function (this: BDDWorld, amountSatoshis: string) {
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }

    if (!this.state.player1) {
      throw new Error('No player1 set');
    }

    const vault = this.state.worker.vault;
    const playerAddress = this.state.player1.address as `0x${string}`;
    const amountBigInt = BigInt(amountSatoshis.replace(/_/g, ''));

    // Production call: TestableVault.withdraw() mirrors Solidity withdraw()
    try {
      const result = await vault.withdraw(amountBigInt, playerAddress);
      (this.state as Record<string, unknown>).withdrawResult = result;
    } catch (error) {
      (this.state as Record<string, unknown>).lastError = error;
    }
  },
);

When(
  /el jugador intenta retirar ([\d.]+) USDC \(menos de (\d+) USDC minimum\)$/,
  async function (this: BDDWorld, _amountUsdcStr: string, _minUsdcStr: string) {
    if (!this.state.worker) throw new Error('BDD worker not booted');
    // This step is for min-withdraw edge cases — the when logic is in auth-withdraw.given
  },
);

/**
 * When the player retries the same withdrawal.
 * Matches: "el jugador reintenta retirar los mismos 10 USDC (con nonce incrementado)"
 */
When(
  /el jugador reintenta retirar los mismos (\d+) USDC \(con nonce incrementado\)\s*$/,
  async function (this: BDDWorld, amountUsdcStr: string) {
    if (!this.state.worker) throw new Error('BDD worker not booted');
    if (!this.state.player1) throw new Error('No player1 set');
    const vault = this.state.worker.vault;
    const playerAddress = this.state.player1.address as `0x${string}`;
    const amountBigInt = BigInt(amountUsdcStr) * 1_000_000n;
    try {
      const result = await vault.withdraw(amountBigInt, playerAddress);
      (this.state as Record<string, unknown>).withdrawResult = result;
    } catch (error) {
      (this.state as Record<string, unknown>).lastError = error;
    }
  },
);
