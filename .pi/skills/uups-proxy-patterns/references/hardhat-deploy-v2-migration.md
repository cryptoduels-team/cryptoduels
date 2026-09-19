# hardhat-deploy v2 (rocketh) — UUPS Migration Reference

> **Verified: 2026-05-01** — Background and migration plan for moving from hardhat-deploy v1 → v2 on Hardhat 3. **Read only** when actually planning the v1 → v2 cutover. CryptoDuels MVP stays on v1 (see SKILL.md Section 6).

---

## 1. Why v2 exists

`hardhat-deploy` v2 is a full rewrite riding on **rocketh**, a framework-agnostic deployment kernel. Hardhat 3 support landed in v2 first; v1 still works on HH3 but does NOT receive new features.

The split into modules (`@rocketh/deploy`, `@rocketh/proxy`, `@rocketh/diamond`) lets the community add deployment mechanisms without forking the whole plugin.

---

## 2. Module map

| Module | Purpose |
|---|---|
| `rocketh` | Kernel: load/save deployments, run scripts, named accounts |
| `@rocketh/deploy` | Bare contract deploys (`deploy` function) |
| `@rocketh/proxy` | Declarative proxy deploys — UUPS, OpenZeppelinTransparent — replaces v1 `proxy:` field via `deployViaProxy` |
| `@rocketh/diamond` | EIP-2535 Diamond proxy deploys |

For UUPS (CryptoDuels' only relevant pattern), only `@rocketh/proxy` matters.

---

## 3. Migration deltas affecting UUPS

### 3.1. `Proxied.sol` import path change

| v1 | v2 |
|---|---|
| `import "hardhat-deploy/solc_0.8/proxy/Proxied.sol";` | `import "@rocketh/proxy/contracts/Proxied.sol";` |

Update **every** Solidity file that inherits or references `Proxied`.

### 3.2. `namedAccounts` moves out of `hardhat.config.ts`

v1: declared inside `hardhat.config.ts`:
```ts
namedAccounts: { deployer: 0, operator: 1 }
```

v2: lives in a new `rocketh.config.ts`:
```ts
// rocketh.config.ts
export default {
  accounts: {
    deployer: { default: 0 },
    operator: { default: 1 },
  },
};
```

Deploy scripts read accounts via `getNamedAccounts()` from rocketh, NOT from HRE.

### 3.3. `deployViaProxy` API

v1 declarative proxy deploy (CryptoDuels current pattern):
```ts
await deploy("CryptoDuelsVault", {
  proxy: {
    proxyContract: "UUPS",
    execute: { init: { methodName: "initialize", args: [...] } },
  },
});
```

v2 equivalent via `@rocketh/proxy`:
```ts
import { deployViaProxy } from "@rocketh/proxy";

await deployViaProxy("CryptoDuelsVault", {
  proxyContract: "UUPS",
  execute: { init: { methodName: "initialize", args: [...] } },
});
```

The semantic model is the same — UUPS still works, `upgradeFunction` overrides still apply for `upgradeToAndCall`.

### 3.4. Hot Contract Replacement (HCR)

Dev-mode feature: editing the implementation auto-reloads it through the proxy. Useful for local iteration, NOT for Saigon/mainnet. Ignore unless doing rapid local prototyping.

### 3.5. Browser-compatible scripts

rocketh deploys can run in browser contexts (in-app deploys via wallet signers). Not relevant for CryptoDuels — operator deploys happen from CI or local CLI.

---

## 4. Migration cost vs benefit

**Cost (CryptoDuels-specific)**:
- Update all `Proxied` Solidity imports (1-2 files)
- Move `namedAccounts` to `rocketh.config.ts`
- Rewrite all `deploy/*.ts` scripts to use `deployViaProxy`
- Re-run Saigon test deploys to validate proxy state preservation
- Update CI scripts that invoke `hardhat deploy`

**Benefit**:
- Modular: future features (Diamond, HCR) available
- Native HH3 path going forward (v1 may bit-rot)
- Browser-compatible scripts (irrelevant for CryptoDuels)

**Decision rule**: stay on **v1 for the MVP**. Migrate only when:
1. HH3 forces a v1 incompatibility (e.g., a v1 detector breaks on a future HH3 minor)
2. A v2-only feature is genuinely needed (Diamond proxy is the realistic trigger — none currently planned)
3. There is a quiet sprint to absorb the migration cost AND a Saigon-validated test deploy gate

Do NOT migrate mid-MVP — upgrade pipelines are critical-path infrastructure, and v1 is stable on HH3 today.

---

## 5. Migration playbook (when ready)

1. Create branch `chore/hardhat-deploy-v2-migration`
2. Install: `pnpm add -D hardhat-deploy@2 @rocketh/deploy @rocketh/proxy rocketh -w contracts`
3. Update `hardhat.config.ts`: remove `namedAccounts`, add rocketh plugin
4. Create `rocketh.config.ts` with accounts
5. Update Solidity `Proxied.sol` imports
6. Rewrite each `deploy/*.ts` script to use `deployViaProxy`
7. Run full test suite: `pnpm --filter contracts test`
8. Deploy fresh stack to Saigon (separate proxy address), run upgrade test
9. Verify storage layout via `hardhat-storage-layout-changes` (Section 7.1 of SKILL.md)
10. Document the migration in `docs/product/PHASES.md` with the cutover date and any gotchas

---

## 6. Reference

- [hardhat-deploy v2 docs (rocketh.dev)](https://rocketh.dev/hardhat-deploy/introduction.html)
- [Migration guide v1 → v2](https://rocketh.dev/hardhat-deploy/documentation/how-to/migration-from-v1.html)
- [`@rocketh/proxy` package](https://www.npmjs.com/package/@rocketh/proxy)
