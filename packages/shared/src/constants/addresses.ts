export const ADDRESSES = Object.freeze({
  mainnet: Object.freeze({
    chainId: 2020,
    usdc: '0x0b7007c13325c48911f73a2dad5fa5dcbf808adc' as `0x${string}`,
    vrf: '0x16a62a921e7fec5bf867ff5c805b662db757b778' as `0x${string}`,
    vault: '' as `0x${string}`, // Pending: set after CryptoDuelsVault deploy (see docs/PHASES.md)
  }),
  saigon: Object.freeze({
    chainId: 202601,
    usdc: '0x067FBFf8990c58Ab90BaE3c97241C5d736053F77' as `0x${string}`,
    vrf: '0xa60c1e07fa030e4b49eb54950adb298ab94dd312' as `0x${string}`,
    vault: '' as `0x${string}`, // Pending: set after CryptoDuelsVault deploy (see docs/PHASES.md)
  }),
} as const);
