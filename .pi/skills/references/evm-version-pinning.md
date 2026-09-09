# Ronin EVM Version Pinning

## Gotcha: Osaka → Amsterdam

Ronin L2 migrated from Osaka to Amsterdam EVM version. Solidity 0.8.28+ defaults to the Amsterdam EVM, which is the correct and only supported version for Ronin.

Why pinning matters:
- When Solidity changes its default EVM version, existing projects may silently target the wrong version
- Pinning `evmVersion` in the hardhat config ensures the compiled bytecode matches what's deployed
- Mismatched EVM versions can produce bytecode that doesn't behave correctly on Ronin's EOA (since the hardfork 12 May 2026)

## Hardhat config reference

```typescript
// contracts/hardhat.config.ts
export default defineConfig({
  solidity: {
    version: '0.8.28',
    settings: {
      evmVersion: 'amsterdam',
      // ...
    },
  },
});
```

## Foundry reference

```toml
# contracts/foundry.toml
evm_version = "amsterdam"
```