# contract-invariant-testing — reference material

## 11. Guided Fuzzing

### Cheatcodes and patterns (Foundry v1.8.1)

| Cheatcode/Feature | Use in invariant tests |
|-------------------|----------------------|
| `vm.getSelectors(address)` | Get all selectors of a contract -- useful for dynamic `targetSelector` setup |
| JSON array length (`vm.parseJson` + `.length`) | Read dynamic array lengths from JSON -- useful for variable-size player fixtures |
| **call_override reentrancy** | Foundry detecta ETH reentrancy automaticamente en invariants (#13127) |

Example -- dynamic selector targeting:

```solidity
bytes4[] memory sels = vm.getSelectors(address(handler));
targetSelector(FuzzSelector({ addr: address(handler), selectors: sels }));
```

### `forge test --symbolic` -- Native Symbolic Testing (v1.8.0, stable)

Foundry v1.8.0 promotes symbolic execution from nightly to a stable opt-in flag ([#14796](https://github.com/foundry-rs/foundry/pull/14796)). Runs Z3 locally, generates counterexamples as regression tests with `--emit-regression`.

**CryptoDuels relevance -- CRITICAL for Invariant 3 (Fee Exactness):**

```bash
# Run symbolic exploration alongside invariant fuzzing
forge test --match-path "foundry/invariant/**" --symbolic

# Emit counterexamples as regression tests
forge test --match-path "foundry/invariant/**" --symbolic --emit-regression
```

Symbolic testing proves fee math precision: `(entryA * feeBps) / 10000 + (entryB * feeBps) / 10000 == (entryA + entryB) * feeBps / 10000` holds under bounded inputs. Combined with bounded arithmetic identities and saturating mul (#16200, #16171), this provides a formal proof layer that fuzzing alone cannot guarantee.

### `forge test --mutate` -- Mutation Testing (v1.8.0, stable)

Foundry v1.8.0 adds native mutation testing ([#13091](https://github.com/foundry-rs/foundry/pull/13091)). Mutates Solidity source and checks if the test suite catches each mutation -- validates that invariant tests are actually effective.

```bash
# Run mutation testing on invariant test suite
forge test --match-path "foundry/invariant/**" --mutate
```

**CryptoDuels use case:** after writing the 4 invariant tests, run `--mutate` to verify each invariant catches real bugs. If a mutation survives, the invariant is too weak or the handler does not exercise the mutated code path.

### `forge fuzz` -- Corpus Replay and Inspection (v1.8.0, stable)

Foundry v1.8.0 adds the `forge fuzz` CLI for managing persisted fuzz corpora ([#14522](https://github.com/foundry-rs/foundry/pull/14522)):

```bash
# subcomandos reales de forge 1.8.3 (verificado con `forge fuzz --help`)
forge fuzz run <test>      # corre solo fuzz + invariantes
forge fuzz replay <test>   # replay de fallos persistidos o entradas del corpus (--corpus-dir)
forge fuzz show <test>     # imprime las entradas del corpus  (antes: `inspect`)
forge fuzz cmin <test>     # minimiza el corpus conservando cobertura (antes: `minimize`)
forge fuzz tmin <test>     # minimiza UNA entrada preservando el fallo  (antes: `minimize`)
```

`forge fuzz inspect` y `forge fuzz minimize` **no existen**: el CLI real es `show` / `cmin` / `tmin`. Un script de CI copiado de la version anterior falla con "unrecognized subcommand".

**CryptoDuels use case:** cuando un invariante falla, `forge fuzz tmin` (o `cmin`) da la secuencia minima e integra con `corpus_dir` para replay en CI.

### Corpus Seeding from Observed Calls (v1.8.0)

Foundry v1.8.0 improves the fuzzer with corpus seeding from observed calls during test execution ([#15220](https://github.com/foundry-rs/foundry/pull/15220)). The fuzzer now seeds the invariant corpus with function calls it observes during `setUp()` and handler execution, plus constant folding and collision-free edge coverage. Result: ~18-19% faster campaign execution and better initial coverage.

**CryptoDuels impact:** the handler `setUp()` (deploying Vault, minting USDC, creating actors) now contributes to corpus seeding -- the fuzzer starts from a more realistic initial state. No config change needed.

### Minimize broken invariant corpus (Foundry v1.7.1+)

Foundry automatically minimizes the broken invariant corpus when an assertion fails, producing a minimal call sequence that still reproduces the failure (#15867). No config change needed -- it runs automatically when an invariant fails.

### Nightly-only: `call_gas_limit` y `forge minimize` (posteriores a v1.9.0)

Todo lo de esta seccion **no esta en v1.9.0** (2026-11-02) ni, por tanto, en el CI del repo (v1.8.3). Usarlo requiere instalar nightly (`foundryup` sin `--version`) y aceptar que el pin del workflow deje de aplicar.

| Feature | Merge | Fuente |
|---|---|---|
| `call_gas_limit` en `[invariant]`: tope de gas por llamada de campana, para que una llamada del handler no se coma el presupuesto de la secuencia | 2026-11-11 | https://github.com/foundry-rs/foundry/pull/18250 |
| `forge minimize` para **valores** del counterexample de invariantes (no solo la secuencia) | 2026-11-16 | https://github.com/foundry-rs/foundry/pull/18195 |
| `forge minimize` para fuzz stateless | 2026-11-11 | https://github.com/foundry-rs/foundry/pull/18196 |

**Por que importa a CryptoDuels:** un counterexample de `INV-Accounting` con 40 llamadas y 12 addresses es ilegible; minimizar valores lo reduce a la secuencia que lo rompe (util para convertirlo en test de regresion en `contracts/test/`). `call_gas_limit` evita que una sola llamada cara (resolucion VRF + split de fees) agote el gas del resto de la campana. Revisar antes de adoptar: el repo valida en v1.8.3, y un test que dependa de estas flags falla en CI.

---

> Actualizaciones de toolchain y config que sostienen la sección 11 → [`11a-toolchain-and-hardhat-config.md`](11a-toolchain-and-hardhat-config.md)
