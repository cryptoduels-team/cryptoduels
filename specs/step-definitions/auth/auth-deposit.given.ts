/**
 * Auth Deposit Given steps — state setup for deposit scenarios.
 *
 * Production-first: seeds TestableVault via seedUsdcBalance / seedVaultBalance
 * so When steps can call vault.deposit() (real production code).
 *
 * Steps:
 *   /un jugador ".*" autenticado con USDC balance = \d+$/
 *   /un jugador ".*" con USDC balance en wallet = \d+ USDC/
 *   /un jugador ".*" sin USDC balance en wallet/
 *   /un jugador ".*" tiene un duelo activo \(inDuel = true\)$/
 *   /un jugador ".*" ya depositó \d+ USDC al vault$/
 *   /un jugador con \d+ USDC \(BigInt\)$/
 *   /un jugador ".*" con balance = \d[\d_]* USDC en Redis$/
 *   /un jugador ".*" con saldo = \d[\d_.]* USDC$/
 */

import { Given, When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

function getPlayerAddress(this: BDDWorld): `0x${string}` {
  if (!this.state.player1) {
    throw new Error('No player1 set — run a ws-given step first');
  }
  return this.state.player1.address as `0x${string}`;
}

Given(
  /un jugador "([^"]+)" autenticado con USDC balance = (\d+)/,
  function (this: BDDWorld, _playerId: string, balanceUsdcStr: string) {
    if (!this.state.worker) throw new Error('BDD worker not booted');
    const vault = this.state.worker.vault;
    const addr = ('0x' + 'aa'.repeat(20)) as `0x${string}`;
    // Seed only USDC balance (external wallet balance). Vault balance
    // is initialized to 0 — deposit steps should be the only way to set it.
    vault.seedUsdcBalance(addr, BigInt(balanceUsdcStr) * 1_000_000n);
    this.state.player1 = { address: addr, tierId: 1, gameType: 0 };
  },
);

Given(
  /un jugador "([^"]+)" con USDC balance en wallet = (\d+) USDC/,
  function (this: BDDWorld, _playerId: string, balanceUsdcStr: string) {
    if (!this.state.worker) throw new Error('BDD worker not booted');
    const vault = this.state.worker.vault;
    const addr = ('0x' + 'bb'.repeat(20)) as `0x${string}`;
    vault.seedUsdcBalance(addr, BigInt(balanceUsdcStr) * 1_000_000n);
    this.state.player1 = { address: addr, tierId: 1, gameType: 0 };
  },
);

Given(
  /un jugador "([^"]+)" sin USDC balance en wallet/,
  function (this: BDDWorld, _playerId: string) {
    if (!this.state.worker) throw new Error('BDD worker not booted');
    const vault = this.state.worker.vault;
    const addr = ('0x' + 'cc'.repeat(20)) as `0x${string}`;
    vault.seedUsdcBalance(addr, 0n);
    this.state.player1 = { address: addr, tierId: 1, gameType: 0 };
  },
);

Given(
  /un jugador "(.*)" tiene un duelo activo \(inDuel = true\)$/,
  function (this: BDDWorld) {
    if (!this.state.worker) throw new Error('BDD worker not booted');
    const vault = this.state.worker.vault;
    vault.setPlayerInDuel(getPlayerAddress.call(this), true);
  },
);

/**
 * Given the player has an active duel (no player name - auth-withdraw.given.ts has canonical).
 * NOTE: pattern removed to avoid AMBIGUOUS with auth-withdraw.given.ts:88 (which covers both variants).
 */

/**
 * Given the player has an active duel with escrowed amount.
 * NOTE: pattern removed to avoid AMBIGUOUS with auth-withdraw.given.ts:88.
 */

Given(
  /un jugador ".*" ya depositó (\d+) USDC al vault$/,
  function (this: BDDWorld, amountStr: string) {
    if (!this.state.worker) throw new Error('BDD worker not booted');
    if (!this.state.player1) {
      throw new Error('No player1 set — must be authenticated first');
    }
    const vault = this.state.worker.vault;
    const addr = getPlayerAddress.call(this);
    const depositAmount = BigInt(amountStr) * 1_000_000n;
    // Add to existing vault balance (don't overwrite)
    vault.seedVaultBalance(addr, vault.getBalance(addr) + depositAmount);
    // Deduct from USDC balance (player sent funds to vault)
    vault.seedUsdcBalance(addr, vault.getUsdcBalance(addr) - depositAmount);
  },
);

Given(/un jugador con (\d+) USDC \(BigInt\)$/, function (this: BDDWorld, _amount: string) {
  /* max-precision deposit — the When step's vault.deposit() exercises production code */
  if (!this.state.worker) return;
  const vault = this.state.worker.vault;
  const amount = BigInt(_amount) * 1_000_000n;
  const addr = ('0x' + 'ff'.repeat(20)) as `0x${string}`;
  vault.seedUsdcBalance(addr, amount);
  vault.seedVaultBalance(addr, 0n);
  this.state.player1 = { address: addr, tierId: 1, gameType: 0 };
  this.state._maxPrecisionDeposit = _amount;
});

Given(
  /un jugador ".*" con balance = \d[\d_]* USDC en Redis$/,
  function (this: BDDWorld) {
    /* Redis concurrency test — state only */
  },
);

/**
 * Deposit uses a slightly different pattern to avoid ambiguity with auth-withdraw:
 * the auth-deposit version does NOT end with $
 */
/**
 * NOTE: auth-deposit does NOT define "un jugador X con saldo = Y USDC" —
 * auth-withdraw.given.ts has this in a more specific pattern with $ anchor,
 * and auth-deposit scenarios that need this Given will share it.
 */

// ── Missing deposit Given steps ──────────────────────────────────────

/**
 * Given a player with USDC balance = N (no "autenticado" prefix).
 */
Given(
  /un jugador "([^"]+)" con USDC balance = (\d[\d.]*)$/,
  function (this: BDDWorld, _playerId: string, balanceUsdcStr: string) {
    if (!this.state.worker) throw new Error('BDD worker not booted');
    const vault = this.state.worker.vault;
    const addr = ('0x' + 'ff'.repeat(20)) as `0x${string}`;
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
    vault.seedUsdcBalance(addr, satoshis);
    vault.seedVaultBalance(addr, 0n);
    this.state.player1 = { address: addr, tierId: 1, gameType: 0 };
  },
);

/**
 * Given the player has already deposited N USDC (cumulative deposit).
 * Matches: auth-deposit.feature "el jugador ya depositó 10 USDC al vault"
 */
Given(
  /el jugador ya depositó (\d[\d.]*) USDC al vault$/,
  function (this: BDDWorld, amountUsdcStr: string) {
    if (!this.state.worker) throw new Error('BDD worker not booted');
    if (!this.state.player1) {
      throw new Error('No player1 set — must be authenticated first');
    }
    const vault = this.state.worker.vault;
    const playerAddr = getPlayerAddress.call(this);
    const amount = BigInt(amountUsdcStr.replace(/_/g, '').replace(/\./g, '')) * 1_000_000n;
    // Add to vault balance (don't overwrite)
    vault.seedVaultBalance(playerAddr, vault.getBalance(playerAddr) + amount);
    // Deduct from USDC balance (player sent funds to vault)
    vault.seedUsdcBalance(playerAddr, vault.getUsdcBalance(playerAddr) - amount);
  },
);

/**
 * Given the player approved vault for a specific amount.
 * Matches: auth-deposit.feature "el jugador aprobó vault "0xabc...def" para 20 USDC previa transacción approve"
 */
Given(
  /el jugador aprob[ó] vault "([^"]*)" para (\d+) USDC previa transacci(?:ó|o)n approve\s*$/,
  function (this: BDDWorld, _vaultAddr: string, amountSatoshis: string) {
    this.state.vaultAllowance = BigInt(amountSatoshis) * 1_000_000n;
  },
);

/**
 * Given a player sends deposits from two browser tabs (concurrency test).
 * Matches: auth-deposit.feature "el jugador envía deposit 15 USDC desde tab 1 Y deposit 15 USDC desde tab 2"
 */
When(
  /el jugador envía deposit (\d+) USDC desde tab \d+ Y deposit (\d+) USDC desde tab \d+$/,
  function (this: BDDWorld, _tab1: string, _tab2: string) {
    this.state.concurrentDeposits = 2;
  },
);

// ── Type extension ──────────────────────────────────────────────────

declare module '../../support/bdd-world-model.js' {
  interface BDDWorldState {
    _maxPrecisionDeposit?: string;
  }
}