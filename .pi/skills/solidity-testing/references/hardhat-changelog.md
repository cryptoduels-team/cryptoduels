# Hardhat Changelog — Versiones Anteriores

> **Lazy-load**: Solo leer si necesitas detalles históricos de HH ≥3.9. Para trabajo actual: instalado **3.21.2**, última **3.22.0**.

## HH 3.22.0 — última estable (2026-11-12)

- **EDR v0.25.1**.
- **New**: cheatcodes `rollSlot(uint64)` y `getSlotNumber()` (EIP-7843, `block.slotnum`) para tests Solidity. **Revierten antes del hardfork Amsterdam** → inutilizables en este repo (`prague`).
- **Fix**: `block.slotnum` devolvía 0 en tests Solidity forkeados.
- **Fix**: los tests Solidity ya no saltan al hardfork por defecto tras `vm.createSelectFork`/`vm.selectFork`/`vm.rollFork`; conservan el hardfork configurado o el `evm_version` inline.
- **Fix**: `--snapshot-check` fallaba con **HHE803** cuando `.gas-snapshot` tenía CRLF (checkouts Windows).
- **Amsterdam experimental**: EIP-8038 (state-access gas repricing), EIP-8037 en `debug_trace*`, `stateGasTracer`.
> [Release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.22.0)

## HH 3.21.x — instalado en este repo (Nov 2026)

- **3.21.2**: EDR v0.25.0, gas accounting de tests con `isolate` (`Vm.Gas.gasTotalUsed`), forge-std v1.17.0 en init templates, `hardhat-slang 0.1.0-alpha.1`.
- **3.21.1**: bugfix ([#8753](https://github.com/NomicFoundation/hardhat/pull/8753)).
- **3.21.0**: base de 3.21.2 ([#8732](https://github.com/NomicFoundation/hardhat/pull/8732)).
> [Release 3.21.2](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.21.2)

## HH 3.20.0 — Breaking: gas cheatcode rename (Oct 2026)

- **Breaking**: `lastCallGas()`/`snapshotGasLastCall()` → `lastFrameGas()`/`snapshotGasLastFrame()`. Gas tracking por CREATE/CREATE2 operations. [Source](https://github.com/NomicFoundation/hardhat/pull/8710)
- **Breaking**: `@nomicfoundation/hardhat-utils@5.0.0` removed `readJsonFileAsStream`, `writeJsonFileAsStream`, `getFileTrueCase`. [Source](https://github.com/NomicFoundation/hardhat/pull/8693)
- **Breaking**: Config vars containing `$`, `$&`, `$`` or `$'` no longer altered when resolved — fixes HD account passphrase issues. [Source](https://github.com/NomicFoundation/hardhat/pull/8705)
- **EDR v0.23.0** upgrade.
- **New**: `lastFrameGas`/`snapshotGasLastFrame` cheatcodes for CREATE/CREATE2 gas tracking. [Source](https://github.com/NomicFoundation/hardhat/pull/8710)
- **New**: hardhat node JSON-RPC CORS headers fixed. [Source](https://github.com/NomicFoundation/hardhat/pull/8697)
- **New**: Precompile call traces included in JSON-RPC call traces. [Source](https://github.com/NomicFoundation/hardhat/pull/8710)
- **New**: Compilation performance via JSON.parse/stringify. [Source](https://github.com/NomicFoundation/hardhat/pull/8565)
- **Fix**: Race condition in solc downloader (spawn EACCES on Windows). [Source](https://github.com/NomicFoundation/hardhat/pull/8572)
> [Source](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.20.0)

## HH 3.19.0 — Amsterdam Experimental (Oct 2026)

Soporte experimental para hardfork Amsterdam de Ethereum L1.
- **EIP-7976**: Calldata floor 64 gas/byte — `calldata` más caro
- **EIP-7981**: Access list +64 gas/byte — access lists más ventajosos
- **EIP-7997**: CREATE2 factory en genesis
- **EIP-8024**: DUPN/SWAPN/EXCHANGE opcodes
- **EIP-8037**: Separación execution gas vs state gas — cambia gas de state creation
- **NO aplica a Ronin** (OP Stack con fork `isthmus`). Solo afecta si se activa Amsterdam en config de test.
> [Source](https://hardhat.org/docs/reference/amsterdam-support)
> [Source](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.19.0)

## HH 3.18.1 — Bugfix (Oct 2026)

- Release de bugfix, sin breaking changes declarados
> [Source](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.18.1)

## HH 3.17.0 (Sep 2026)

- **`gasEstimationMode` config option** — nuevo default `"noInternalOutOfGas"` que previene resultados engañosos de `eth_estimateGas` cuando llamadas internas se quedan sin gas. [Source](https://github.com/NomicFoundation/hardhat/pull/8501)
- **EDR v0.20.0** upgrade. [Source](https://github.com/NomicFoundation/hardhat/pull/8594)
- **Crypto deps major update** — `@noble/hashes` → 2, `@noble/ciphers` → 2, `ethereum-cryptography` → 3, `micro-eth-signer` → 0.19. [Source](https://github.com/NomicFoundation/hardhat/pull/8210)
- **Improved Ethers test performance** — EDR native Keccak-256 (no JS version). [Source](https://github.com/NomicFoundation/hardhat/pull/8580)
- **Config vars no longer leak values in error messages**. [Source](https://github.com/NomicFoundation/hardhat/pull/8596)
- **HD key derivation error fix** — solo muestra el path derivación, no la key completa. [Source](https://github.com/NomicFoundation/hardhat/pull/8596)

## HH 3.9.1 — Breaking: `--snapshot-check` READ-ONLY

`--snapshot-check` ya NO actualiza snapshots; solo detecta drift.
- Pipeline CI: primero `--snapshot --write` en push main, luego `--snapshot-check` en PR.
- No existe `--snapshot-check --write` — es siempre read-only.
> [Source](https://github.com/NomicFoundation/hardhat/pull/8391)

## HH 3.10.0 — Breaking + New

- **EIP-712 stricter name resolution** — collectors con nombres ambiguos fallan. `TypedDataEncoder` throws.
  Verificar `EIP712Domain` name match exacto entre contrato y test.
  > [Source](https://github.com/NomicFoundation/hardhat/pull/8417)
- **`memoryLimit`** — gas limit per file compilation. Previene OOM con mocks/interfaces extensas.
- **`fuzz.timeout`** — timeout explicito para fuzz/invariant tests (ms).
  Config: `solidity.fuzz.defaultRunSettings.timeout` en hardhat.config.ts.
  > [Source](https://github.com/NomicFoundation/hardhat/pull/8411)

## HH 3.11.0 — New: Extended Amsterdam

Soporte experimental para hardfork Amsterdam (Ethereum L1).
- EIP-7778 (gas accounting sin refunds) + EIP-7928 (block-level access lists).
- **NO relevante para Ronin** (OP Stack con fork `isthmus`).
> [Source](https://github.com/NomicFoundation/hardhat/pull/8447)

## HH 3.11.1 — New + Breaking

- **`paths.sources` + `paths.tests.solidity` overlap fix** — directorios en ambos tratados como source, no test.
  > [Source](https://github.com/NomicFoundation/hardhat/pull/8452)
- **Remove Hardhat 2 option from `--init`** — HH3-only init going forward.
  > [Source](https://github.com/NomicFoundation/hardhat/pull/8451)

## HH 3.12.0 — New + Bugfixes

- **`--grep-exclude`** — excluye tests por nombre (Solidity + Mocha). Complementa `--grep`.
  ```bash
  pnpm exec hardhat test --grep "Vault" --grep-exclude "integration"
  ```
  > [Source](https://github.com/NomicFoundation/hardhat/pull/8442)
- **Stack traces vacíos en Solidity failures** — fix para `-vvv` (HH 3.12+) y invariant initial check.
  Umbral `-vvvvv`+ en HH 3.13.0+ para evitar memory leak.
  > [Source](https://github.com/NomicFoundation/hardhat/pull/8472)
- **EIP-7843 SLOTNUM experimental** — `SLOTNUM` opcode en hardfork Amsterdam. No aplica a Ronin.
  > [Source](https://github.com/NomicFoundation/hardhat/pull/8472)

## HH 3.13.0 — Features y Fixes

- **`--tolerance`** para `--snapshot-check` — permite drift porcentual entre gas snapshots.
  `hardhat test --snapshot-check --tolerance 5` ([PR #8487](https://github.com/NomicFoundation/hardhat/pull/8487))
- **`configVariable` fallback** — valores por defecto para `configVariable` en `hardhat.config.ts`.
  Mejora DX para configuración multi-entorno. ([PR #8453](https://github.com/NomicFoundation/hardhat/pull/8453))
- **HHE27 custom error** — detección de fallos en carga de bindings nativos `edr`/`solidity-analyzer`.
  ([PR #8490](https://github.com/NomicFoundation/hardhat/pull/8490))
- **Stack traces solo a `-vvvvv`+** — umbral subido para evitar memory leak en suites grandes.
  Antes `-vvv` ahora `-vvvvv`+. ([PR #8454](https://github.com/NomicFoundation/hardhat/pull/8454))
- **`mining.interval: 0`** ya no rejected — `0` era válido (desactiva interval mining) y ahora permitido.
  ([PR #8486](https://github.com/NomicFoundation/hardhat/pull/8486))

## HH 3.14.0 (Aug 2026)

> **Breaking**: Gas snapshots ahora usan **BigInt** — `--gas-stats` y `--snapshot` calculan diffs con BigInt, no más overflow en valores grandes.
> [Source](https://github.com/NomicFoundation/hardhat/pull/8488)
- **Hex counterexamples** — calldata, sender, address de fuzz counterexamples ahora hex strings (`0x3e2033b3...`).
  > [Source](https://github.com/NomicFoundation/hardhat/pull/8500)
- **setUp() stack traces fix** — fixed missing Solidity test stack traces when setUp() fails.
  > [Source](https://github.com/NomicFoundation/hardhat/pull/8540)
- **EDR platform packages as optionalDependencies** — reduce install size de node_modules.
  > [Source](https://github.com/NomicFoundation/hardhat/pull/8540)
- **Holesky removed** — Holesky testnet (chain id 17000) shutdown. Sin impacto para CryptoDuels.
  > [Source](https://github.com/NomicFoundation/hardhat/pull/8522)
- **SolResolver containment** — fixed for paths sharing prefix with project root or node_modules.
  > [Source](https://github.com/NomicFoundation/hardhat/pull/8514)
- **solx compiler type migration** — hardhat-slang-solx migró a `slangSolx` type (EDR 0.16.0).
  > [Source](https://github.com/NomicFoundation/hardhat/pull/8540)