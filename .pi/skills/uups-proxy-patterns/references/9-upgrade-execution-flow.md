# uups-proxy-patterns — reference material

## 9. Upgrade Execution Flow

When proxy ownership = Gnosis Safe (mainnet):

> **Safe en Ronin (verificado 2026-11-24)**: upstream Safe latest es v1.5.0 (2025-07-03), pero en Ronin solo existe el despliegue canónico de **Safe 1.3.0** ([safe-deployments](https://github.com/safe-global/safe-deployments), chain 2020). Los upgrades UUPS siguen ejecutándose vía Safe 1.3.0 — no asumas APIs de 1.4/1.5 en el flujo de upgrade.

```
1. Deploy new implementation (EOA — no proxy interaction)
   npx hardhat deploy --network ronin --tags CryptoDuelsVaultV2

2. Verify new implementation on Sourcify
   npx hardhat sourcify --endpoint https://sourcify.roninchain.com/server/ --network ronin

3. Encode upgradeToAndCall calldata
   encodeFunctionData({ abi: VaultAbi, functionName: 'upgradeToAndCall',
                         args: [NEW_IMPL_ADDRESS, '0x'] })

4. Safe owner proposes tx to proxy address
   Target: VAULT_PROXY_ADDRESS
   Value: 0
   Data: <encoded calldata>

5. Co-signers confirm via multisig.roninchain.com

6. Any owner executes after threshold reached

7. Verify: vault.implementation() == NEW_IMPL_ADDRESS
           vault.owner() unchanged
           sum(balances) + sum(escrows) == USDC.balanceOf(proxy)
```

For testnet upgrades where deployer is still owner, the deploy script handles it automatically.

---

## 10. Testing Upgrades

Full test code: [`references/upgrade-examples.md`](references/upgrade-examples.md)

```typescript
// Pattern: deploy V1 → upgrade to V2 → verify state preserved
it("preserves state after upgrade", async () => {
    const { vault, deployer } = await loadFixture(deployV1Fixture);

    // Set state in V1
    await vault.connect(deployer).someFunction(42);
    expect(await vault.storedValue()).to.equal(42);

    // Deploy V2 implementation
    const VaultV2 = await ethers.getContractFactory("CryptoDuelsVaultV2");
    const implV2 = await VaultV2.deploy(VRF_COORDINATOR);

    // Upgrade via owner
    await vault.connect(deployer).upgradeToAndCall(
        await implV2.getAddress(), "0x"
    );

    // Verify state preserved
    const vaultV2 = VaultV2.attach(await vault.getAddress());
    expect(await vaultV2.storedValue()).to.equal(42); // must equal 42, not 0
});
```

---

## 11. Anti-Patterns

| Anti-Pattern | Why It Fails | Fix |
|---|---|---|
| `TransparentUpgradeableProxy` + OZ v5 on Ronin | ProxyAdmin auto-created, not whitelisted | Use UUPS only |
| `@openzeppelin/hardhat-upgrades` on Ronin | Uses TransparentProxy internally | Use `hardhat-deploy` |
| Missing `_disableInitializers()` in constructor | Attacker initializes bare implementation, takes ownership | Always add to constructor |
| Missing `/// @custom:oz-upgrades-unsafe-allow constructor` | OZ plugin refuses to compile | Add the annotation |
| `_authorizeUpgrade` with no access control | Anyone can upgrade the proxy | Use `onlyOwner` or `onlyRole(DEFAULT_ADMIN_ROLE)` |
| Reordering storage variables in V2 | Corrupts all stored data | Append-only, never reorder |
| Removing a storage variable | Corrupts downstream slots | Replace with `uint256 private _deprecated_varName` |
| No `__gap` in base contracts | No room to add vars in base contract later | Always add `uint256[50] private __gap` |
| Not reducing `__gap` when adding vars | Total slot count changes, may collide | Reduce gap size by the number of new slots added |
| Using `upgradeTo` with OZ v5 | Removed in v5 — only `upgradeToAndCall` exists | Use `upgradeToAndCall(addr, "0x")` |
| Skipping Saigon test for mainnet upgrade | Unknown state preservation bugs | Always test upgrade flow on Saigon first |
| Upgrading with active duels | State inconsistency during mid-duel upgrade | Drain `activeDuelCount` to 0 first |
| Not committing `deployments/` artifacts | hardhat-deploy loses proxy address, re-deploys fresh | Always commit `deployments/<network>/` to git |
| OZ v5.5+ imports `Initializable`/`UUPSUpgradeable` from `-upgradeable` | Aliases redirect silently now, REMOVED in v6 | Use `@openzeppelin/contracts/proxy/utils/...` for stateless contracts (Section 4) |
| Skipping storage layout validation pre-upgrade | `hardhat-deploy` does NOT validate; OZ plugin not viable on Ronin | Run `pnpm --filter contracts storage:check` — compare `offset` + `slot` (packing reuse); check `mtime(build-info) > mtime(.sol)` for staleness (PR #255) |
| Mixing `__gap` and ERC-7201 in same contract version | Layout becomes ambiguous; tooling cannot validate | Pick ONE per contract version. Migrate to ERC-7201 only on a fresh contract, never retrofit (Section 5.1) |
| Dropping `_authorizeUpgrade` / `proxiableUUID()` in new impl | OZ ERC-1822 compliance check blocks upgrade, OR proxy is permanently bricked if check bypassed | CI must diff UUPS hooks across versions; `proxiableUUID()` MUST return `keccak256("eip1967.proxy.implementation")` |
| Calling `initialize()` a second time in V2 | `initializer` modifier reverts | Use `reinitializer(2)` for V2 migration state; increment version each upgrade |
| OZ v4 → v5 storage migration deadlock | ERC-7201 namespaced slots (v5) are incompatible with sequential slots (v4). Upgrading from OZ v4 to v5 base contracts on live proxy = unrecoverable state | NEVER upgrade OZ major version on a deployed proxy without a full storage migration plan and Saigon validation |
| OZ v5.6+ ERC1967Proxy without initialize() | `ERC1967ProxyUninitialized` revert — proxy never deployed | Always include `execute.init` in hardhat-deploy proxy config (Section 6); never create proxies programmatically without init |

> **OWASP SC Top 10:2026 — SC10 Proxy & Upgradeability** ([scs.owasp.org/sctop10](https://scs.owasp.org/sctop10/)). New category in 2026 triggered by the 2025 uninitialized proxy attack campaign ($10M+ across protocols). Sub-vector coverage for CryptoDuels:
>
> | SC10 Sub-vector | Section | CryptoDuels mitigation |
> |---|---|---|
> | Uninitialized implementation | §4, §11 | `_disableInitializers()` in constructor; atomic proxy init via hardhat-deploy |
> | Storage layout collision | §5, §7.1, §11 | Append-only + `__gap`; `storage:check` CI gate (PR #255); include `offset` in diff |
> | Unauthorized upgrade (`_authorizeUpgrade`) | §4, §11 | `onlyRole(DEFAULT_ADMIN_ROLE)` + Gnosis Safe multisig ownership |
> | Upgrade bricking (missing UUPS hooks) | §8 #9, §11 | `proxiableUUID()` retention check; CI UUPS hook diff; Saigon validation |
> | Re-initialization / state reset | §4, §11 | `reinitializer(N)` pattern; `initializer` modifier blocks double-init |
> | Unsafe upgrade execution | §7.5 | `SimulateCall` pre-deploy validation; Saigon fork test before mainnet |
>
> Run `slither-check-upgradeability` before every upgrade.

---

## 12. Reference Map

| Skill / File | When to read |
|---|---|
| [`references/upgrade-examples.md`](references/upgrade-examples.md) | Full Vault.sol V1/V2 code, deploy scripts, upgrade test |
| [`references/hardhat-deploy-v2-migration.md`](references/hardhat-deploy-v2-migration.md) | Referencia histórica del cutover v1→v2 ya ejecutado (estado 2026-11-24); leer para detalles de API v1/v2 |
| `solidity-ronin/SKILL.md` | Contract architecture, OZ v5 import patterns, VRF, custom errors |
| `solidity-ronin/references/uups-hardhat-deploy.md` | hardhat.config.ts, deploy script deep dive |
| `deploy-ronin/SKILL.md` | Pre-deploy checklist, post-deploy init, Saigon → mainnet pipeline |
| `gnosis-safe-multisig/SKILL.md` | Proposing upgrade tx via Safe SDK, multisig.roninchain.com |
| `defi-security/SKILL.md` | Uninitialized implementation attack, storage collision, upgrade security |
