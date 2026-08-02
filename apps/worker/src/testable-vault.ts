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
    super(
      `InsufficientBalance: ${player} has ${available} but needs ${required}`,
    );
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
  private depositListeners: Array<(player: `0x${string}`, amount: bigint) => void> = [];
  private withdrawListeners: Array<(player: `0x${string}`, amount: bigint) => void> = [];

  seedUsdcBalance(player: `0x${string}`, amount: bigint): void {
    this.usdcBalances.set(player, amount);
  }

  seedVaultBalance(player: `0x${string}`, amount: bigint): void {
    this.vaultBalances.set(player, amount);
  }

  getBalance(player: `0x${string}`): bigint {
    return this.vaultBalances.get(player) ?? 0n;
  }

  getUsdcBalance(player: `0x${string}`): bigint {
    return this.usdcBalances.get(player) ?? 0n;
  }

  onDeposit(listener: (player: `0x${string}`, amount: bigint) => void): void {
    this.depositListeners.push(listener);
  }

  onWithdraw(listener: (player: `0x${string}`, amount: bigint) => void): void {
    this.withdrawListeners.push(listener);
  }

  async deposit(amount: bigint, player: `0x${string}`): Promise<VaultResult> {
    if (amount === 0n) {
      throw new ZeroAmountError();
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
        console.error(JSON.stringify({
          event: 'deposit-listener-error',
          player,
          amount: amount.toString(),
          error: e instanceof Error ? e.message : String(e),
        }));
      }
    }

    return { events: [event] };
  }

  async withdraw(amount: bigint, player: `0x${string}`): Promise<VaultResult> {
    if (amount === 0n) {
      throw new ZeroAmountError();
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
        console.error(JSON.stringify({
          event: 'withdraw-listener-error',
          player,
          amount: amount.toString(),
          error: e instanceof Error ? e.message : String(e),
        }));
      }
    }

    return { events: [event] };
  }
}