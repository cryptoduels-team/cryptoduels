/**
 * Shared constants of the wagmi test harness.
 *
 * Their own module because the harness and the receipt builders both need them
 * and neither may import the other (the harness re-exports the builders).
 */
export const HARNESS_ADDRESS = '0xabc1234567890abcdef1234567890abcdef12345' as const;

export const HARNESS_TX_HASH = `0x${'88'.repeat(32)}` as const;
