export interface Player {
  readonly address: `0x${string}`;
  readonly balance: bigint;
  readonly escrow: bigint;
  readonly inDuel: boolean;
}
