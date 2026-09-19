export declare const DEFAULT_ADMIN_ROLE: "0x0000000000000000000000000000000000000000000000000000000000000000";
export declare const OPERATOR_ROLE: `0x${string}`;
export declare const TIER_1: {
    id: 1;
    amount: bigint;
    feeBps: number;
    active: boolean;
};
export declare const TIER_2: {
    id: 2;
    amount: bigint;
    feeBps: number;
    active: boolean;
};
export declare const TIER_3: {
    id: 3;
    amount: bigint;
    feeBps: number;
    active: boolean;
};
export declare const DuelStatus: {
    readonly NONE: 0;
    readonly ACTIVE: 1;
    readonly RESOLVED: 2;
    readonly CANCELLED: 3;
};
export declare const GameType: {
    readonly CoinFlip: 0;
    readonly Dice: 1;
    readonly HigherLower: 2;
};
export declare const DUEL_FIELD: {
    readonly player1: 0;
    readonly player2: 1;
    readonly amount: 2;
    readonly gameType: 3;
    readonly tier: 4;
    readonly status: 5;
    readonly createdBlock: 6;
    readonly vrfRequestHash: 7;
};
/**
 * Construct seeds for deterministic testing.
 * Bit layout: [0-7] = p1 raw, [8-15] = p2 raw, [16] = tiebreaker
 */
export declare function deriveTestSeed(p1Raw: number, p2Raw: number, tiebreaker?: 0 | 1): bigint;
//# sourceMappingURL=constants.d.ts.map