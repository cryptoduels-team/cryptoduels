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

## 7. `shadowing-state` on `__gap` between OZ base contracts (OZ v5.x)

**What Slither says:** `OwnableUpgradeable.__gap` shadows `ContextUpgradeable.__gap` — High Impact, High Confidence.

**Why it's false:** OpenZeppelin defines `__gap` in multiple base contracts intentionally as a storage gap reservation pattern. The shadowing is expected and harmless.

**Fix:** `--exclude-dependencies` suprime este finding al excluir el paquete OZ. No añadir inline suppression en código tuyo.

## 8. OZ v5.5.0 — imports desde `contracts-upgradeable` deprecados

**What Slither may flag:** Paths duplicados o resolución ambigua si `Initializable`/`UUPSUpgradeable` se importan desde `@openzeppelin/contracts-upgradeable/proxy/utils/`.

**Why it happens:** Desde OZ v5.5.0, esos contratos ya no se transpilas — el paquete upgradeable solo tiene aliases que redirigen a `@openzeppelin/contracts`. Los aliases funcionan hoy pero serán eliminados en la próxima major (v6).

**Fix:** Migrar imports a `@openzeppelin/contracts/proxy/utils/Initializable.sol` y `UUPSUpgradeable.sol`. Mientras tanto, `--exclude-dependencies` limpia el ruido de análisis.

## 9. OZ v4 vs v5 mixing (real issue)

**WARNING:** If upgrading a proxy originally deployed with OZ v4 to an implementation using OZ v5, the proxy can break completely (all values reset to zero/false). This is due to storage layout changes between OZ v4 and v5. CryptoDuels uses OZ v5 from the start, so this only applies if importing third-party contracts built on v4.

---

## Inline Suppression Pattern

```solidity
// slither-disable-next-line reentrancy-eth — CEI pattern verified, SafeERC20 used
function withdraw(uint256 amount) external nonReentrant {
    // ...
}
```

**Rule:** Every inline suppression MUST have a comment explaining why.
