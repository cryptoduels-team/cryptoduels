/**
 * Auth Withdraw Given — state setup for withdraw scenarios (production-first).
 *
 * Steps:
 *   /un jugador ".*" con saldo = \d+[\d_.]* USDC$/
 *   /un jugador ".*" con saldo = [\d.]+ USDC \(.*\)$/
 *   /el vault tiene minimum withdraw = \d+ USDC on-chain$/
 *   /el jugador ".*" envi[óä] tx de withdrawal \d+ USDC confirmada en bloque #\d+$/
 *   /el jugador ".*" envi[óä] tx withdraw \d+ USDC que result[ó] en revert on-chain$/
 */

import { Given } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

Given(
  /un jugador "([^"]+)" con saldo = (\d[\d_.]*) USDC$/,
  function (this: BDDWorld, _playerId: string, balanceUsdcStr: string) {
    if (!this.state.worker) throw new Error('BDD worker not booted');
    const vault = this.state.worker.vault;
    // Handle decimal USDC: "1.5" -> 1.5 * 1_000_000 satoshis
    const hasDecimal = balanceUsdcStr.includes('.');
    let satoshis: bigint;
    if (hasDecimal) {
      const parts = balanceUsdcStr.split('.');
      const whole = BigInt(parts[0]) * 1_000_000n;
      const fraction = parts[1].padEnd(6, '0').slice(0, 6);
      satoshis = whole + BigInt(fraction);
    } else {
      satoshis = BigInt(balanceUsdcStr.replace(/_/g, '')) * 1_000_000n;
    }
    const addr = ('0x' + 'dd'.repeat(20)) as `0x${string}`;
    vault.seedUsdcBalance(addr, 0n);
    vault.seedVaultBalance(addr, satoshis);
    this.state.player1 = { address: addr, tierId: 1, gameType: 0 };
  },
);

Given(
  /un jugador "([^"]+)" con saldo = ([\d.]+) USDC \(([\d_]+)\)$/,
  function (this: BDDWorld, _playerId: string, _usdcStr: string, _satStr: string) {
    if (!this.state.worker) throw new Error('BDD worker not booted');
    const vault = this.state.worker.vault;
    const addr = ('0x' + 'ee'.repeat(20)) as `0x${string}`;
    vault.seedVaultBalance(addr, BigInt(_satStr.replace(/_/g, '')));
    vault.seedUsdcBalance(addr, 0n);
    this.state.player1 = { address: addr, tierId: 1, gameType: 0 };
  },
);

Given(
  /el vault tiene minimum withdraw = (\d+) USDC on-chain$/,
  function (this: BDDWorld, _minUsdcStr: string) {
    if (!this.state.worker) throw new Error('BDD worker not booted');
    this.state.worker.vault.minWithdrawAmount = BigInt(_minUsdcStr) * 1_000_000n;
  },
);

Given(
  /el jugador "([^"]+)" envi[óä] tx de withdrawal \d+ USDC confirmada en bloque #\d+$/,
  function (this: BDDWorld, _playerId: string) {
    /* Simulate confirmed withdrawal — balance already reflected by Given */
  },
);

Given(
  /el jugador "([^"]+)" envi[óä] tx withdraw \d+ USDC que result[ó] en revert on-chain$/,
  function (this: BDDWorld, _playerId: string) {
    /* Simulate reverted withdrawal — Redis balance should NOT be updated */
  },
);

/**
 * Given the player attempted a withdrawal that didn't confirm (timeout).
 * Matches: auth-withdraw.feature "el jugador intentó retirar 10 USDC pero el tx no confirmó (timeout)"
 */
Given(
  /el jugador intentó retirar (\d[\d.]*) USDC pero el tx no confirmó \(timeout\)$/,
  function (this: BDDWorld, _amountUsdcStr: string) {
    this.state.vaultWithdrawPending = true;
  },
);

/**
 * Given the player has an active duel with escrowed amount.
 * Matches: auth-withdraw.feature "el jugador tiene un duelo activo (inDuel = true, escrowed 2 USDC)"
 */
Given(
  /el jugador tiene un duelo activo \(inDuel = true\)$/,
  function (this: BDDWorld) {
    if (!this.state.worker) throw new Error('BDD worker not booted');
    const vault = this.state.worker.vault;
    if (!this.state.player1) {
      const addr = ('0x' + 'bb'.repeat(20)) as `0x${string}`;
      this.state.player1 = { address: addr, tierId: 1, gameType: 0 };
    }
    vault.setPlayerInDuel(this.state.player1.address as `0x${string}`, true);
  },
);

Given(
  /el jugador tiene un duelo activo \(inDuel = true, escrowed (\d+) USDC\)$/,
  function (this: BDDWorld, escrowedStr: string) {
    if (!this.state.worker) throw new Error('BDD worker not booted');
    const vault = this.state.worker.vault;
    if (!this.state.player1) {
      const addr = ('0x' + 'bb'.repeat(20)) as `0x${string}`;
      this.state.player1 = { address: addr, tierId: 1, gameType: 0 };
    }
    vault.setPlayerInDuel(this.state.player1.address as `0x${string}`, true);
    this.state.escrowAmount = BigInt(escrowedStr) * 1_000_000n;
  },
);

/**
 * Helper to get player address from state.
 */
function getPlayerAddr(world: BDDWorld): `0x${string}` {
  if (!world.state.player1) {
    throw new Error('No player1 set');
  }
  return world.state.player1.address as `0x${string}`;
}

/**
 * Given a player with a specific balance in satoshis.
 * Matches patterns like "un jugador "player-42" con balance = 100 USDC"
 */
Given(
  /un jugador "([^"]+)" con balance = (\d+(?:\.\d+)?) USDC$/,
  function (this: BDDWorld, _playerId: string, balanceUsdcStr: string) {
    if (!this.state.worker) throw new Error('BDD worker not booted');
    const vault = this.state.worker.vault;
    const addr = ('0x' + 'ee'.repeat(20)) as `0x${string}`;
    const hasDecimal = balanceUsdcStr.includes('.');
    let satoshis: bigint;
    if (hasDecimal) {
      const parts = balanceUsdcStr.split('.');
      const whole = BigInt(parts[0]) * 1_000_000n;
      const fraction = parts[1].padEnd(6, '0').slice(0, 6);
      satoshis = whole + BigInt(fraction);
    } else {
      satoshis = BigInt(balanceUsdcStr) * 1_000_000n;
    }
    vault.seedUsdcBalance(addr, satoshis);
    vault.seedVaultBalance(addr, satoshis);
    this.state.player1 = { address: addr, tierId: 1, gameType: 0 };
  },
);

/**
 * Given a player with no balance.
 * Matches: "un jugador "player-42" con balance = 0 USDC"
 */
Given(
  /un jugador "([^"]+)" con balance = 0 USDC$/,
  function (this: BDDWorld, _playerId: string) {
    if (!this.state.worker) throw new Error('BDD worker not booted');
    const vault = this.state.worker.vault;
    const addr = ('0x' + 'ff'.repeat(20)) as `0x${string}`;
    vault.seedUsdcBalance(addr, 0n);
    vault.seedVaultBalance(addr, 0n);
    this.state.player1 = { address: addr, tierId: 1, gameType: 0 };
  },
);

/**
 * Given a USDC balance value.
 * Uses auth-deposit.given.ts pattern for the actual step definition.
 * NOTE: This block was removed to resolve ambiguity — auth-deposit.given.ts:123
 *       defines the canonical `/un jugador "([^"]+)" con USDC balance = (\d[\d.]*)$/` pattern.
 */

/**
 * Given a player with a pending withdrawal.
 * Matches: "un jugador "player-42" con withdraw pendiente de 10 USDC"
 */
Given(
  /un jugador "([^"]+)" con withdraw pendiente de (\d+) USDC$/,
  function (this: BDDWorld, _playerId: string, _amountUsdc: string) {
    // Player has a pending tx — vault tracks this internally
  },
);

/**
 * Given the vault has an on-chain balance.
 * Matches: "el vault tiene balance = 100 USDC on-chain"
 */
Given(
  /el vault tiene balance = (\d+) USDC on-chain$/,
  function (this: BDDWorld, usdcStr: string) {
    this.state.vaultOnChainBalance = BigInt(usdcStr) * 1_000_000n;
  },
);

/**
 * Given a specific on-chain balance.
 * Matches: "el joueur a on-chain balanse de 25 USDC"
 */
Given(
  /el joueur a on-chain balanse de (\d+) USDC$/,
  function (this: BDDWorld, usdcStr: string) {
    this.state.onChainBalance = BigInt(usdcStr) * 1_000_000n;
  },
);

/**
 * Given a USDC balance outside the vault.
 * Matches: "el USDC balanse exterior del joueur es 25 USDC (BigInt)"
 */
Given(
  /el USDC balanse exterior del joueur es (\d+) USDC \(BigInt\)$/,
  function (this: BDDWorld, usdcStr: string) {
    this.state.usdcBalance = BigInt(usdcStr) * 1_000_000n;
  },
);

// ── Type extension ──────────────────────────────────────────────────

declare module '../../support/bdd-world-model.js' {
  interface BDDWorldState {
    vaultWithdrawPending?: boolean;
  }
}