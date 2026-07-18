/**
 * Single source of truth for canonical contract addresses on Ronin.
 *
 * Type policy: addresses MUST always be either a valid `0x${string}` (deployed)
 * or `undefined` (pending deploy). The previous shape used `'' as 0x${string}`
 * which is a TypeScript lie — runtime can be empty but the compiler treats it
 * as a valid hex address. That cast was the root cause of the F2-P3.1 refactor:
 * downstream code assumed the type contract held when it didn't, opening the
 * door to "typo mainnet vs Saigon = fund loss" (AGENTS.md).
 */
export const ADDRESSES = Object.freeze({
    mainnet: Object.freeze({
        chainId: 2020,
        usdc: '0x0b7007c13325c48911f73a2dad5fa5dcbf808adc',
        vrf: '0x16a62a921e7fec5bf867ff5c805b662db757b778',
        vault: undefined, // Pending: set after CryptoDuelsVault deploy (see docs/PHASES.md)
        gameResolver: undefined, // Pending: set after GameResolver deploy
    }),
    saigon: Object.freeze({
        chainId: 202601,
        usdc: '0x067FBFf8990c58Ab90BaE3c97241C5d736053F77',
        vrf: '0xa60c1e07fa030e4b49eb54950adb298ab94dd312',
        vault: '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e',
        gameResolver: '0x660fc36b4851ed888ab69beeb6c81e3e436a6a8c',
    }),
});
//# sourceMappingURL=addresses.js.map