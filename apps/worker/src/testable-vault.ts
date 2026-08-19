/**
 * TestableVault — TypeScript mirror of CryptoDuelsVault.sol deposit()/withdraw().
 *
 * Mirrors Solidity custom errors and events so BDD step definitions can
 * exercise the same error paths as on-chain logic.
 *
 * @module testable-vault
 */

export class ZeroAmountError extends Error {
  override readonly name = 'ZeroAmount';
  constructor() {
    super('ZeroAmount');
  }
}

export class InsufficientBalanceError extends Error {
  override readonly name = 'InsufficientBalance';
  constructor(
    public readonly player: `0x${string}`,
    public readonly required: bigint,
    public readonly available: bigint,
  ) {
    super(`InsufficientBalance: ${player} has ${available} but needs ${required}`);
  }
}

export type VaultEvent = {
  type: string;
  player: `0x${string}`;
  amount: bigint;
};

export type VaultResult = { events: VaultEvent[] };

export class TestableVault {
  private vaultBalances: Map<string, bigint> = new Map();
  private usdcBalances: Map<string, bigint> = new Map();
  private inDuelMap: Map<string, boolean> = new Map();
  private pendingDeposits: Map<string, bigint> = new Map();
  minWithdrawAmount: bigint = 1_000_000n; // default 1 USDC (6 decimales)
  private depositListeners: Array<(player: `0x${string}`, amount: bigint) => void> = [];
  private withdrawListeners: Array<(player: `0x${string}`, amount: bigint) => void> = [];

  /** Semilla balanza USDC del jugador (wallet exterior antes del depósito). */
  seedUsdcBalance(player: `0x${string}`, amount: bigint): void {
    const id = (this as any)._id;
    if (id) console.log(`[vault] id=${id} seedUsdcBalance(${player}, ${amount})`);
    this.usdcBalances.set(player, amount);
  }

  /** Semilla balanza del jugador en vault (saldo después de depósito). */
  seedVaultBalance(player: `0x${string}`, amount: bigint): void {
    const id = (this as any)._id;
    if (id) console.log(`[vault] id=${id} seedVaultBalance(${player}, ${amount})`);
    this.vaultBalances.set(player, amount);
  }

  /** Obtiene el balanza del jugador en vault (fondos depositados). */
  getBalance(player: `0x${string}`): bigint {
    return this.vaultBalances.get(player) ?? 0n;
  }

  /** Obtiene el balanza exterior USDC del jugador. */
  getUsdcBalance(player: `0x${string}`): bigint {
    return this.usdcBalances.get(player) ?? 0n;
  }

  /** Verifica si el jugador tiene un duelo activo (inDuel). */
  hasActiveDuel(player: `0x${string}`): boolean {
    return this.inDuelMap.get(player) ?? false;
  }

  /** Configura el estado inDuel para test setups. */
  setPlayerInDuel(player: `0x${string}`, inDuel: boolean): void {
    this.inDuelMap.set(player, inDuel);
  }

  /** Registra un depósito pendiente para un jugador. */
  addPendingDeposit(player: `0x${string}`, amount: bigint): void {
    const existing = this.pendingDeposits.get(player) ?? 0n;
    this.pendingDeposits.set(player, existing + amount);
  }

  /** Obtén depósitos pendientes para un jugador. */
  getPendingDeposits(player: `0x${string}`): bigint {
    return this.pendingDeposits.get(player) ?? 0n;
  }

  /** Resetea todo el estado del vault para tests. */
  reset(): void {
    this.vaultBalances.clear();
    this.usdcBalances.clear();
    this.inDuelMap.clear();
    this.pendingDeposits.clear();
  }

  onDeposit(listener: (player: `0x${string}`, amount: bigint) => void): void {
    this.depositListeners.push(listener);
  }

  onWithdraw(listener: (player: `0x${string}`, amount: bigint) => void): void {
    this.withdrawListeners.push(listener);
  }

  /**
   * Credit prize to a player's vault balance — simulates duel resolution payout.
   * Unlike deposit(), this does NOT consume USDC balance (prize comes from escrow,
   * not from the player's outside wallet). Emits an Awarded event.
   */
  async creditPrize(amount: bigint, player: `0x${string}`): Promise<VaultResult> {
    if (amount === 0n) {
      throw new ZeroAmountError();
    }

    this.vaultBalances.set(player, (this.vaultBalances.get(player) ?? 0n) + amount);
    const event: VaultEvent = { type: 'Awarded', player, amount };

    return { events: [event] };
  }

  async deposit(amount: bigint, player: `0x${string}`): Promise<VaultResult> {
    const id = (this as any)._id;
    if (id && amount === 10000000n) {
      console.log(
        `[vault] id=${id} deposit(${amount}) BEFORE usdcBal=${this.usdcBalances.get(player)} vaultBal=${this.vaultBalances.get(player)}`,
      );
    }
    if (amount === 0n) {
      throw new ZeroAmountError();
    }

    // Verificar inDuel: nunca bloquea depósitos, pero registra el estado
    if (this.hasActiveDuel(player)) {
      this.addPendingDeposit(player, amount);
    }

    const usdcBalance = this.usdcBalances.get(player) ?? 0n;
    const vaultBal = this.vaultBalances.get(player) ?? 0n;
    if (usdcBalance < amount) {
      throw new InsufficientBalanceError(player, amount, usdcBalance);
    }

    this.usdcBalances.set(player, usdcBalance - amount);
    this.vaultBalances.set(player, vaultBal + amount);

    const event: VaultEvent = { type: 'Deposited', player, amount };

    for (const listener of this.depositListeners) {
      try {
        listener(player, amount);
      } catch (e) {
        console.error(
          JSON.stringify({
            event: 'deposit-listener-error',
            player,
            amount: amount.toString(),
            error: e instanceof Error ? e.message : String(e),
          }),
        );
      }
    }

    return { events: [event] };
  }

  async withdraw(amount: bigint, player: `0x${string}`): Promise<VaultResult> {
    if (amount === 0n) {
      throw new ZeroAmountError();
    }

    // inDuel check: nunca permite retiro con duelo activo
    if (this.hasActiveDuel(player)) {
      throw new Error('PlayerHasActiveDuel');
    }

    // minWithdraw check
    if (amount < this.minWithdrawAmount) {
      throw new Error('BelowMinWithdraw');
    }

    const vaultBal = this.vaultBalances.get(player) ?? 0n;
    if (vaultBal < amount) {
      throw new InsufficientBalanceError(player, amount, vaultBal);
    }

    // Mirror CryptoDuelsVault.sol: deduct vault balance + transfer USDC back
    this.vaultBalances.set(player, vaultBal - amount);
    const currentUsdc = this.usdcBalances.get(player) ?? 0n;
    this.usdcBalances.set(player, currentUsdc + amount);

    const event: VaultEvent = { type: 'Withdrawn', player, amount };

    for (const listener of this.withdrawListeners) {
      try {
        listener(player, amount);
      } catch (e) {
        console.error(
          JSON.stringify({
            event: 'withdraw-listener-error',
            player,
            amount: amount.toString(),
            error: e instanceof Error ? e.message : String(e),
          }),
        );
      }
    }

    return { events: [event] };
  }
}
