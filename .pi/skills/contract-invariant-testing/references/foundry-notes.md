# Foundry Notes — Version Updates & Anti-Patterns

> Companion reference for `contract-invariant-testing` SKILL.md.
> Load when writing Foundry invariant test code or reviewing Foundry version changes.
> See SKILL.md §11a for the changelog summary and §3a–3h for version-specific gotchas.

---

## 0z. Foundry v1.10.0 — Latest Stable (2026-11-19)

Source: [v1.10.0 release](https://github.com/foundry-rs/foundry/releases) (2026-11-19). v1.9.0 y v1.10.0 son estables; el CI de CryptoDuels corre **v1.8.3** (2 releases de drift).

Markado «action required» en el release. Cambios breaking:

- **`evm2` sustituye a revm** — regenerar gas snapshots.
- **`vm.setArbitraryStorage` deja los slots frios** (sin gas).
- **Halting call bajo `vm.expectRevert` consume todo el gas forwarding** (salvo en isolate).
- **Snapshot fuzzing ON por defecto en invariantes** — las campanas reanudan desde estados de runs anteriores; handlers/`afterInvariant` que asuman estado fresco pueden fallar (impacto directo en INV-Accounting / INV-VRFIdempotency de CryptoDuels).
- **Test discovery solo en suites bajo `src|test|script`** — el repo usa `test = "foundry"` en `foundry.toml`; verificar discovery antes de subir el pin.

Novedades: counterexamples minimizados en fuzz/invariant fallidos (#18195), `invariant.call_gas_limit`, `forge equivalence`. El libro de Foundry migró de `book.getfoundry.sh` a `www.getfoundry.sh/reference/` (redirecciones confirmadas).

---

## 0y. Foundry v1.9.0 — detalle (2026-11-02)

Source: [v1.9.0 release](https://github.com/foundry-rs/foundry/releases/tag/v1.9.0). Resumen compacto en SKILL.md §3f; aqui el detalle no critico:

- **SolDB:** `--debug` abre SolDB (memoria ~27.6 GiB → 0.92 GiB); `--dump` escribe bundle SolDB en vez de JSON.
- **`forge properties` / `forge exploit`:** herramientas complementarias de descubrimiento de bugs — no sustituyen los invariantes manuales.
- **Fork reuse 26x**, invariant shrinking 35x, `fork_prefetch` (opt-in), transient storage cheatcodes (`vm.storeTransient`/`vm.loadTransient`), `forge coverage --report gaps` (JSON de items sin cubrir).
- **Gas:** `dynamic_test_linking` cobra creation gas (regenerar snapshots, #17732); `gasTotalUsed` (isolate) separa `gasRefunded`; flamegraph/evm-profile excluyen refunds (#17728).
- **Remappings relativos al project root cambian metadatos del bytecode** (#17507): verificar bytecode consistente con remappings absolutos.

---

## 0. Hardhat 3.22.0 — Amsterdam + EIP-7843 cheatcodes (2026-11-12)

Current stable: **3.22.0** (2026-11-12, [release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.22.0)); el repo instala **3.21.2** (lockfile) y el CI de Foundry corre **v1.8.3**.

| Cambio | Accion en este repo |
|---|---|
| `rollSlot(uint64)` / `getSlotNumber()` (`block.slotnum`, EIP-7843) | **No usar.** Ambos revierten en EVM pre-Amsterdam y el repo compila `evm_version = "prague"` (ADR-0028). Es una advertencia, no una recomendacion. |
| EIP-8038 state-access repricing (Amsterdam experimental) | Solo afecta si se activa `hardfork: "amsterdam"`; Ronin no lo usa. |
| Dimensiones EIP-8037 en `debug_trace*` (`executionGasUsed`, `stateGasUsed`, `gasRefund`, `stateGasReservoir`) + `stateGasTracer` | Cero antes de Amsterdam: no aportan a este repo. |
| `isIsolateMode()` | Verifica que `isolate = true` (una llamada del handler = una tx). |
| `--coverage` con `--no-compile` sin instrumentar ahora es error | El repo usa `forge coverage --ir-minimum`, no Hardhat coverage. |
| Fix `--snapshot-check` con CRLF en Windows (HHE803) | Relevante: este workspace es Windows. |

---

## 0b. Hardhat 3.20.0 — Gas Tracking Breaking + EDR v0.23.0 (2026-10-15)

Released **3.20.0** (2026-10-15). Source: [3.20.0](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.20.0).

### **BREAKING**: `lastCallGas` / `snapshotGasLastCall` → `lastFrameGas` / `snapshotGasLastFrame` (#8710)

Two gas cheatcodes were renamed/renamed. The old names still work as aliases for now but are deprecated.

```javascript
// EDR v0.23.0+ API (new names)
lastFrameGas()           // gas consumed by the most recent CREATE/CREATE2 frame
snapshotGasLastFrame(label)

// Deprecated aliases (3.20.0+ still works, warn, will be removed)
lastCallGas()            // deprecated — use lastFrameGas()
snapshotGasLastCall(label) // deprecated — use snapshotGasLastFrame()
```

**CryptoDuels invariant impact:**
- Tests using gas snapshots via the old API will continue working but emit deprecation warnings
- Gas tracking is now per CREATE/CREATE2 frame, not just top-level call — more accurate for nested contract creation
- If `forge snapshot` totals change (>5% delta) after upgrade, verify the new frame-level accounting

### EDR upgraded to v0.23.0

The embedded EDR engine is upgraded to v0.23.0. API compatible with prior versions but may include subtle gas/trace/state-diff behavioral changes. Pin to a known version if CI gas baselines drift.

### Amsterdam expanded: EIP-2780, EIP-8246

3.20.0 adds EIP-2780 (BEACON root handling) and EIP-8246 (new blockhash opcode) to the Amsterdam experimental hardfork. **Experimental only** — Ronin does NOT use Amsterdam. Do NOT activate `hardfork: "amsterdam"` in test configs that share deployment settings with Ronin.

---

## 0. Foundry v1.8.5 — Latest Stable (2026-10-05)

Current stable: **v1.8.5** (released 2026-10-05). Full changelog: [v1.8.4...v1.8.5](https://github.com/foundry-rs/foundry/releases/tag/v1.8.5).

### v1.8.5 — BREAKING: `env` / `envOr` Revert on Malformed Values ([#16924](https://github.com/foundry-rs/foundry/releases/tag/v1.8.5))

`env` and `envOr` now **revert** on malformed values instead of silently falling back to defaults.

**Impact on invariant/fuzz profiles:** any profile that reads `FOUNDRY_` env vars via `envOr` will now revert if the value is malformed (empty, non-numeric, etc.).

**Mitigation:** wrap in `try/catch` or ensure env vars are always valid before running invariant campaigns.

### v1.8.5 — Other Changes

- `cast decode-tx --json` structured output ([#17317](https://github.com/foundry-rs/foundry/releases/tag/v1.8.5)) — useful for parsing decode results in shell scripts
- Rust API removals (crate consumers only — no impact on Solidity tests)

---

## 0b. Foundry v1.8.4 — Invariant Failure Replay (2026-10-01)

Full changelog: [v1.8.3...v1.8.4](https://github.com/foundry-rs/foundry/releases/tag/v1.8.4).

### Invariant Failure Replay — Full Persistence ([#16953](https://github.com/foundry-rs/foundry/releases/tag/v1.8.4))

Previously, invariant failures written to the corpus were not fully replayable in CI. Now:
- Corpus entries from failed invariant runs are preserved
- CI can deterministically replay the exact failing sequence
- Combined with `corpus_dir`, enables reproducible CI runs

### Other v1.8.4 Changes

- Prank depth fix ([#16921](https://github.com/foundry-rs/foundry/releases/tag/v1.8.4)) — `startPrank` at various call depths now works correctly

---

## 0a. forge-std v1.17.0 (2026-09-30)

Source: [v1.17.0 release](https://github.com/foundry-rs/forge-std/releases/tag/v1.17.0).

### BREAKING: `Vm.Gas` gains `gasStateUsed` field (requires Foundry >=1.8.3)

If handlers or invariant tests explicitly initialize a `Vm.Gas` struct, the layout changed:

```solidity
// v1.17.0+ requires all fields including gasStateUsed
Vm.Gas memory g = Vm.Gas({
    gasConsumed: 0,
    gasCovered: 0,
    gasRefunded: 0,
    gasStateUsed: 0  // NEW
});
```

### StdStorage Improvements (relevant for handler contracts)

- Short strings and `bytes` storage reads now reliable
- Signed `<256 bits` storage slots handled correctly
- More robust `sload`/`sstore` targeting — fewer false positives on ghost variables

### New Cheatcodes

- `StdSecp256k1` — elliptic curve key derivation
- `Vm::slotNumber()` — read block slot number (EIP-7843). **Aviso:** requiere un hardfork >= Amsterdam; con `evm_version = "prague"` (el del repo) no existe `block.slotnum`. No usar aqui.
- `eth_getProof` helper
- JSON/FFI helpers for structured data parsing

### Chain config-only mode

Some chain configurations are now read-only. Useful for multi-chain invariant simulations.

### Repo pin note

CryptoDuels repo pins forge-std at SHA `bf647bd6` (= **v1.16.2**, 2026-06-30, [tags](https://github.com/foundry-rs/forge-std/tags)). To upgrade:
```bash
npm pkg set forge-std='github:foundry-rs/forge-std#v1.17.0'
cd contracts && forge reinit
```

---

## 0. Foundry v1.8.3 — Updates from v1.8.1/v1.7.1

Previous stable: **v1.8.3** (released 2026-09-15). Superseded by v1.8.5.

### v1.8.3 — Breaking / High Impact

**Gas snapshot compatibility** — `forge snapshot` totals for isolated tests with refunds changed ([#16864](https://github.com/foundry-rs/foundry/pull/16864)). If invariant tests use `startSnapshotGas`/`stopSnapshotGas`, review differences before regenerating baselines. Invariant assertions (`assertEq`) are unaffected.

**rustls security patch** (RUSTSEC-2026-0285, [#16856](https://github.com/foundry-rs/foundry/pull/16856)) — v1.8.2 was **pulled**; always pin to v1.8.3+ in CI.

### v1.8.3 — Invariant Testing Improvements

- **Stateful branch-frontier artifacts** ([#16614](https://github.com/foundry-rs/foundry/pull/16614), [#16823](https://github.com/foundry-rs/foundry/pull/16823)): symbolic follow-up feeds invariant-failing sequences back into corpus. Improve edge case discovery in properties after initial failure.
- **Invariant corpus preservation** ([#16837](https://github.com/foundry-rs/foundry/pull/16837)): bug fix — previously some useful invariant corpus entries were discarded. Corpus now persists correctly between runs.
- **Separated corpus paths for overloaded fuzz tests** ([#16307](https://github.com/foundry-rs/foundry/pull/16307)): prevents corpus contamination between overloaded function signatures.
- **Symbolic execution alignment** ([#16579](https://github.com/foundry-rs/foundry/pull/16579), [#16668](https://github.com/foundry-rs/foundry/pull/16668), [#16735](https://github.com/foundry-rs/foundry/pull/16735)): `expectCall`, `expectRevert`, `mockCall`, and `vm.isContext` now match concrete Forge execution in symbolic mode.
- **Coverage fixes** ([#16835](https://github.com/foundry-rs/foundry/pull/16835), [#16836](https://github.com/foundry-rs/foundry/pull/16836)): Yul branch outcome tracking and line attribution before branch bodies now correct.

### v1.8.1 Features (already documented in v1.7.1 section above)

`--isolate` DEFAULT (#15226), `--symbolic` (#14796), `--mutate` (#13091), `forge fuzz` CLI (#14522), corpus seeding (#15220) — all present in v1.8.5 as documented in §0–§0b below.

### Other v1.8.x Changes (low impact for invariant testing)

- `forge reinit` for submodule management (#16508)
- Lint default changed to high/medium/low severities (#16622) — excludes test dirs by default
- `vm.getSlotNumber()` / `vm.rollSlot()` for EIP-7843 block slots (#16784)
- `expectSafeMemory` panic fix on short calldata (#16576)
- Dynamic test linking fix for parenthesized constructor expressions (#16854)

---

## 1. Foundry v1.7.1 — Major Updates (STABLE RELEASE) Foundry 2026-08-03 — Recent Fixes

Foundry v1.7.1 is the current stable release (Immutable Release pipeline, #14496). Key changes that affect invariant testing:

### Osaka Hardfork Default (#13112)

Osaka is now the default hardfork. `block.number` and `block.timestamp` return `uint64` instead of `uint256`:

```solidity
// ANTES (pre-Osaka)
uint256 blockNum = block.number;    // uint256
uint256 blockTime = block.timestamp; // uint256

// DESPUÉS (Osaka+)
uint64 blockNum = block.number;     // uint64 — no overflow possible
uint64 blockTime = block.timestamp;  // uint64
```

### BREAKING: Fuzz Seed Random by Default (#13309)

`forge test` is now **non-deterministic by default**. Each run generates a new random fuzz seed.

```bash
# Reproduce a failure reported in CI
forge test --fuzz-seed 0x1234567890abcdef
# Deterministic in CI (sequential counter mode)
forge test --fuzz-seed counter
```

### Fuzz Seed in `forge coverage` (#14610)

`--fuzz-seed` is effective in `forge coverage` — useful for CI reproducible coverage results.

### `check_interval` Config — 3.6x Faster Invariant Runs (#13133)

New `[invariant]` config: `check_interval = N` controls how many fuzz calls occur between invariant checks. With `check_interval = 2`, campaigns run ~3.6x faster with minimal loss in bug detection.

### Time-Based Invariant Fuzzing (#12616)

New config options: `max_time_delay` and `max_block_delay`. For VRF callback testing across time-divergent sequences, set `max_time_delay = 86400` (1 day).

### Improved Reentrancy Detection — `call_override` (#13127)

Foundry now uses `call_override` invariants to detect ETH reentrancy attacks. No config change needed for CryptoDuels tests.

### Invariant Optimization Mode — `int256` (#13196)

Invariant functions can return `int256` to specify optimization targets:

```solidity
function invariant_feeDrift() external returns (int256) {
    int256 actual   = int256(vault.collectedFees());
    int256 expected = int256(handler.ghost_expectedFees());
    return actual - expected; // Foundry maximizes this; > 0 means bug
}
```

### Stateless Fuzzing in Parallel (#12713)

Multiple worker threads for stateless fuzz tests (not just invariant tests).

### Breaking: Compilation Fails with Unresolved Imports (#12848)

Foundry now **errors on compilation** when imports cannot be resolved.

### Breaking: `copyStorage` / `setArbitraryStorage` Marked Unsafe (#13882)

These cheatcodes remain functional but emit a warning. Recommended alternative: deploy a snapshot contract that reads all state explicitly.

### v1.7.1 Patches

- `expectRevert` no longer reverts for CREATE frames (#14615)
- `expectEmit` now properly preserves reverts (#14615)
- Reverter-address enforcement for CREATE frames (#14615)

### Immutable Release Pipeline (#14496)

Foundry v1.0.0+ uses an immutable release pipeline — no nightly rollbacks, no mutable versions. Pin with `foundryup --version v1.7.1` for CI.

### Fuzz Replay Runs Preserved (#15996)

Persisted fuzz failure replay runs no longer consume the campaign's generated fuzz runs budget. Behavior applies automatically when `corpus_dir` is configured.

### Multi-Profile Library Linking (#16000)

Forge now tracks library addresses per artifact rather than flattening by `(path, name)`, preventing collisions when the same library is compiled under multiple compiler profiles.

---

## 2. Slither 0.11.6 — Solidity 0.8.35 + ERC7201

Slither 0.11.6 adds support for Solc 0.8.35 and the comptime builtin `ERC7201` (#3015).

- **Solc 0.8.35**: relevant if migrating to 0.8.36. Slither 0.11.6 correctly detects warnings and patterns of 0.8.35+.
- **ERC7201 comptime**: if CryptoDuels implements storage namespaces via ERC7201, Slither 0.11.6 includes specific rules for detecting ERC7201 violations. Vault doesn't use namespaces currently but keeping 0.11.6 ready for when it does.

---

## 3. Anti-Patterns (Full Table)

| Anti-Pattern | Problem | Fix |
|--------------|---------|-----|
| No handler contract | 99%+ of calls revert — no meaningful state reached | Always write a handler for complex contracts |
| Unbounded `amount` in handler | Arithmetic overflow or irrelevant reverts | `bound(amount, 1e6, 1e12)` |
| `assume` for every precondition | Hits `max_assume_rejects`, run aborts | Use `bound` and `deal` instead |
| `fail_on_revert = false` without tracking | Reverts silently skipped — false confidence | Enable after handler is bounded; track call counts |
| Ghost variables replicating contract logic | Masks bugs present in both | Read contract state directly in invariants |
| `targetContract(address(vault))` directly | Fuzzer calls internal helpers, hits access controls | Target only the handler |
| Single actor in handler | Misses multi-player interaction bugs | Use actor array with at least 5 addresses |
| No VRF duplicate-callback test | Idempotency bug undetected | `MockVRF.fulfillTwice()` in handler |
| Testing only happy path sequences | Cancelation, pausing paths ignored | Add `cancelDuel`, `pause` to handler selectors |
| Low `depth` (default 15) | Doesn't reach complex multi-step states | Set `depth = 100` for accounting invariants |
| No `corpus_dir` in CI | Coverage gains not replayed across runs | Configure `corpus_dir` in `foundry.toml` |
| Invariant function that reads only one player | Misses balance-shift between players | Iterate all actors in every accounting invariant |

---

## 4. OpenZeppelin v5.7.0 — `at()`→`pos()` Deprecation (#6494)

OpenZeppelin **v5.7.0** (fuente: https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6494) deprecated the `.at()` method on several collection types:
- `Checkpoints`
- `DoubleEndedQueue`
- `EnumerableMap`
- `EnumerableSet`

The replacement is `.pos()` which returns the current position/index. For invariant tests that use these collections in handlers or mocks, update calls:

```solidity
// ANTES (v5.6.x — deprecated en 5.7.0)
uint256 idx = map.at(key);

// AHORA (v5.7.0+)
uint256 idx = map.pos(key);
```

**Impacto para CryptoDuels:** si los handler contracts o los mock contracts usan `EnumerableMap`/`EnumerableSet` para tracking de estado (e.g. duel tracking, actor management), actualizar a `.pos()`. El Vault principal probablemente no usa estos tipos directamente, pero los tests mock sí.

---

## 5. Reference Map (Expanded URLs)

| Topic | Resource |
|-------|----------|
| Full handler + invariant test code | `references/invariant-examples.md` |
| Medusa config + Halmos stateful patterns | `references/medusa-halmos.md` |
| Foundry version updates & anti-patterns | `references/foundry-notes.md` |
| Hardhat test patterns | `.pi/skills/solidity-testing` |
| Security invariant definitions | `docs/product/SECURITY.md` |
| Ronin VRF interface | `.pi/skills/solidity-ronin` |
| DeFi security audit checklist | `.pi/skills/defi-security` |
| Foundry official invariant docs | https://getfoundry.sh/forge/advanced-testing/invariant-testing/ |
| WETH handler reference | https://github.com/horsefacts/weth-invariant-testing |
| Echidna repository | https://github.com/crytic/echidna |
| Medusa repository | https://github.com/crytic/medusa |
| Halmos (a16z symbolic) | https://github.com/a16z/halmos |
| Halmos stateful invariants guide | https://a16zcrypto.com/posts/article/implementing-stateful-invariant-testing-with-halmos/ |
| Recon / create-chimera-app starter | https://github.com/Recon-Fuzz/create-chimera-app |
| Solidity fuzzer benchmark (devdacian/Cyfrin) — Medusa 8/8 | https://github.com/devdacian/solidity-fuzzing-comparison |
| Fast-check ^4.8.0 (property-based for worker/JS layer) | `.pi/skills/vitest-worker-testing` |
| Foundry fuzzing metrics JSON output format | https://getfoundry.sh/forge/advanced-testing/invariant-testing |
| **Hardhat 3.20.0 release** | https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.20.0 |
| **Hardhat 3.20.0: lastFrameGas breaking (#8710)** | https://github.com/NomicFoundation/hardhat/pull/8710 |
| **Hardhat Amsterdam support guide** | https://hardhat.org/docs/reference/amsterdam-support |