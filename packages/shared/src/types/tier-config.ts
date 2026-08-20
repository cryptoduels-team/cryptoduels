export class TierConfig {
  private constructor(
    readonly amount: bigint,
    readonly feeBps: number,
    readonly active: boolean,
  ) {
    if (feeBps < 0 || feeBps > 10000) {
      throw new Error('feeBps must be 0-10000');
    }
    if (amount <= 0n) {
      throw new Error('amount must be positive');
    }
  }

  static create(amount: bigint, feeBps: number, active: boolean): TierConfig {
    return new TierConfig(amount, feeBps, active);
  }

  calculateFee(): bigint {
    return (this.amount * 2n * BigInt(this.feeBps)) / 10000n;
  }

  equals(other: TierConfig): boolean {
    return (
      this.amount === other.amount && this.feeBps === other.feeBps && this.active === other.active
    );
  }
}
