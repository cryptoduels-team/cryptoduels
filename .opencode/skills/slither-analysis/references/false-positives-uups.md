# Slither False Positives — UUPS + OpenZeppelin v5

CryptoDuels uses UUPS proxies with OpenZeppelin v5, which triggers several known false positives.

**Root cause:** Slither's proxy detection algorithm checks for the word "Proxy" in contract names — a known limitation that cannot confirm whether a contract is actually an upgradeable proxy. This causes false positives on many OZ internal contracts.

## 1. `unprotected-upgradeable-contract` on OZ base contracts

**What Slither says:** "Anyone can delete the contract with UUPSUpgradeable.upgradeTo()"

**Why it's false:** In OZ v5, `upgradeTo` is protected by both `onlyProxy` modifier and `_authorizeUpgrade`. The `initializer` modifier protects `initialize()`. Slither maintainers have acknowledged: "we prefer false positives over false negatives" for this detector.

**Fix:** Use `--exclude-dependencies` to suppress OZ internals.

**OZ v5 note:** Adding `onlyProxy` to `initialize()` can also silence this warning, though it's not always necessary.

## 2. `controlled-delegatecall` on ERC1967 internals

**What Slither says:** Delegatecall target is user-controlled in ERC1967Upgrade.

**Why it's false:** This is the standard UUPS upgrade mechanism. The target is validated through `_authorizeUpgrade`.

**Fix:** Suppress with `--exclude-dependencies`. Verify custom contracts do NOT add their own `delegatecall`.

## 3. `pragma` version warnings

**What Slither says:** Version constraint too loose, use a specific version.

**Why it's false:** We pin `pragma solidity 0.8.28` — not a range. Slither sometimes misreads.

**Fix:** Exclude with `--exclude pragma` or ignore in triage.

## 4. `naming-convention` on storage gaps

**What Slither says:** Variable `__gap` does not follow naming convention.

**Why it's false:** `__gap` is the standard OpenZeppelin convention for proxy storage gaps.

**Fix:** Ignore or exclude with `--exclude naming-convention`.

## 5. `missing-zero-check` on initializer parameters

**What Slither says:** Missing zero-address check on constructor parameter.

**Why it's false:** We use `initialize()` not constructors. Zero-checks may be intentionally deferred or handled by OZ `initializer` modifier.

**Fix:** Evaluate case-by-case. Add zero-checks where genuinely missing.

## 6. UUPS "bricking" risk (real — not false positive)

**WARNING:** If an upgrade deploys an implementation that lacks the `upgradeTo` function, the proxy becomes permanently immutable. Funds can be trapped if the new logic is flawed, as the mechanism to perform a subsequent upgrade is lost.

Slither does NOT catch this. Only `slither-check-upgradeability` + manual review catches it. Run:

```bash
cd contracts && slither-check-upgradeability . CryptoDuelsVault
```

## 7. OZ v4 vs v5 mixing (real issue)

**WARNING:** If upgrading a proxy originally deployed with OZ v4 to an implementation using OZ v5, the proxy can break completely (all values reset to zero/false). This is due to storage layout changes between OZ v4 and v5. CryptoDuels uses OZ v5 from the start, so this only applies if importing third-party contracts built on v4.

---

## slither-check-upgradeability — Full Check Matrix (17 checks)

Run: `cd contracts && slither-check-upgradeability . CryptoDuelsVault`

| Check | What | Impact | Proxy | V2 |
|-------|------|--------|-------|-----|
| `became-constant` | Variables that should not be constant | High | — | X |
| `function-id-collision` | Functions IDs collision | High | X | — |
| `function-shadowing` | Functions shadowing | High | X | — |
| `missing-calls` | Missing calls to init functions | High | — | — |
| `missing-init-modifier` | `initializer()` not called | High | — | — |
| `multiple-calls` | Init functions called multiple times | High | — | — |
| `order-vars-contracts` | Incorrect vars order with v2 | High | — | X |
| `order-vars-proxy` | Incorrect vars order with proxy | High | X | — |
| `variables-initialized` | State vars with initial value | High | — | — |
| `were-constant` | Variables that should be constant | High | — | X |
| `extra-vars-proxy` | Extra vars in the proxy | Medium | X | — |
| `missing-variables` | Variable missing in v2 | Medium | — | X |
| `extra-vars-v2` | Extra vars in v2 | Info | — | X |
| `init-inherited` | `Initializable` not inherited | Info | — | — |
| `init-missing` | `Initializable` missing | Info | — | — |
| `initialize-target` | Init function that must be called | Info | — | — |
| `initializer-missing` | `initializer()` missing | Info | — | — |

Full matrix: [slither wiki](https://github.com/crytic/slither/blob/master/docs/src/tools/Upgradeability-Checks.md)

---

## 8. `custom-storage-layout` — Not a FP, a real check (0.11.5+)

**What Slither says:** Storage slot collisions between implementation versions.

**Why it matters:** 0.11.5 added `custom-storage-layout` detector (PR #2863). This is NOT a false positive — it's a real finding that must be investigated. Each UUPS upgrade must preserve the storage layout: no changing slot positions, no adding non-gap variables before `__gap`, and `__gap` size must be adjusted if new state vars are added.

CryptoDuels: If `CryptoDuelsVault` or `GameResolver` add new state variables, the next `slither-check-upgradeability` run must include `custom-storage-layout` output.

**Fix:** Compare storage layouts between versions. Use OZ `__gap[N]` convention to reserve slots.

---

## Inline Suppression Pattern

```solidity
// slither-disable-next-line reentrancy-eth — CEI pattern verified, SafeERC20 used
function withdraw(uint256 amount) external nonReentrant {
    // ...
}
```

**Rule:** Every inline suppression MUST have a comment explaining why.
