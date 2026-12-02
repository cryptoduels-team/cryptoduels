---

name: operator-wallet-management
description: >-
  Operator hot wallet management for CryptoDuels backend worker on Ronin.
  Nonce queue, EIP-1559 gas estimation, Replace-by-Fee, stuck tx recovery,
  balance monitoring, volume caps, key rotation, and viem walletClient patterns.
  Triggers on operator, nonce, gas, transaction, sendTransaction, retry, stuck,
  balance, RON, key rotation, walletClient, hot wallet, RBF, volume cap, alert.
trigger: "cuando se implementa el operator wallet, se gestionan transacciones del backend, o se recuperan transacciones atascadas"
scope: backend
auto_invoke:
  - "Implementing operator transaction sending"
  - "Managing nonces for concurrent transactions"
  - "Implementing nonce assignment for concurrent operator transactions"
  - "Handling stuck or failed transactions"
  - "Recovering stuck or gapped transactions on Ronin"
  - "Monitoring operator wallet balance"
  - "Rotating operator keys"
  - "Configuring EIP-1559 gas parameters for operator sends"
  - "Batching multiple duel transactions in sequence"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  filePattern:
    - "**/operator/**"
    - "**/*signer*"
    - "**/nonce/**"
    - "**/transaction/**"
    - "**/*nonce*"
    - "**/*gas*"
    - "**/*retry*"
    - "**/*pending*"
  bashPattern:
    - "nonce"
    - "getTransactionCount"
    - "sendTransaction"
    - "waitForTransactionReceipt"
    - "maxFeePerGas"
    - "maxPriorityFeePerGas"
    - "speed-up"
    - "cancel tx"
  priority: 85

---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/operator-examples.md` — concrete viem walletClient code examples (setup, tx-sender, key rotation)
> - `references/nonce-queue.md` — queue internals: `NonceQueue.sync()`/`enqueue()`/`recoverStuckTransactions()`, in-flight tracker, RBF, gap recovery
> - `references/balance-monitoring.md` — threshold evaluator, webhook alerts, VRF runway (`servableDuels`), volume cap implementation
> - `references/balance-monitoring.md` — threshold evaluator, webhook alerts, VRF runway calc, volume cap implementation
> - `references/security-playbooks.md` — key compromise response sequence, on-chain rate limit contract patterns, defense-in-depth
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> **Refresh 2026-12-01 (incremental — versiones + deuda de re-test).** Verificado contra los `package.json` del repo y [releases](https://github.com/wevm/viem/releases); el pin no cambia: `viem` **2.57.16** en los cuatro workspaces, `effect` **4.1.4** (`apps/worker`).
> - **`viem` latest = 2.58.8** (2026-11-26) ([releases](https://github.com/wevm/viem/releases), [registry](https://registry.npmjs.org/viem)). Quedan 5 parches de línea sin adoptar (hasta **2.57.20**, 2026-11-15): #5515 `publicKeyToAddress` (en el refresh de 2026-11-17), #5513 `fromRlp` rechaza RLP no canónico, #5508 `getTypesForEIP712Domain` incluye todos los campos de dominio presentes ([fuente](https://github.com/wevm/viem/releases)). Ninguno toca la vía del operator wallet; la deuda que sí le importa al wallet sigue siendo la cache de #5543 (2.58.0, documentada en el refresh de 2026-11-17), que crecía una entrada por client y vive en `prepareTransactionRequest` — el camino de gas estimation EIP-1559 que este wallet llama en cada envío.
> - **2.58.1 (#5584)** — fix del colgón de unsubscribe en los transportes WS/IPC ([fuente](https://github.com/wevm/viem/releases)). Es el candidato del bug que motivó el pin 2.57.16, pero el fix **no confirma 1:1** el issue original: el pin **se mantiene**. Deuda de re-test documentada: antes de subir, reproducir el hang de unsubscribe sobre 2.58.1+ y cerrarlo con un test, no con el changelog.
> - **2.58.4** — fix de `viem/op-stack` withdrawals con `DisputeGameFactory` compartido (OP Stack Upgrade 22 "Lagoon") ([fuente](https://github.com/wevm/viem/releases)). N/A: el worker no usa withdrawals de `viem/op-stack`.
> - **Advisories**: cero en `wevm/viem` (consultado 2026-12-01, [security advisories](https://github.com/wevm/viem/security/advisories)); los tres typosquats del refresh de 2026-11-24 siguen activos — la regla "solo `viem` exacto" no cambia.
> - **`effect` latest = 4.1.7** (2026-11-27), patch-only desde 4.1.3; 4.1.7 arregla el `Pool.get` colgado tras una adquisición fallida (#10988) ([releases](https://github.com/Effect-TS/effect/releases)). El pin del repo ya es 4.1.4 ≥ floor 4.1.3: la advertencia de 4.1.2 queda retirada (§ 6.6).
> - **Node 24** (runtime del worker): en maintenance desde 2026-10-20, EOL 2028-04-30 ([schedule](https://raw.githubusercontent.com/nodejs/Release/main/schedule.json)) — sin acción hasta entonces.
>
> **Refresh 2026-11-24 (incremental — versión + transporte).** `viem` latest = **2.58.4** (2026-11-21); el pin del repo sigue en **2.57.16**. Los patches 2.58.1–2.58.4 son sin breaking ([releases](https://github.com/wevm/viem/releases), [registry](https://registry.npmjs.org/viem/latest)).
> - **2.58.1 (#5578, #5594, #5595)** — fixes de transporte: una respuesta HTTP vacía lanza `HttpRequestError` en vez de resolver `undefined`; los lotes `http` emparejan respuesta/requests por id; y el ranking de `fallback()` ya no ancla el primer puesto a un transporte que falla con latencias a 0 ms. **Por qué importa**: `createClients()` usa `fallback()` cuando `RONIN_RPC_FALLBACK_URLS` lista endpoints (§ 2) — con las versiones anteriores un primario que respondía rápido pero vacío seguía siendo el elegido. ([fuente](https://github.com/wevm/viem/releases/tag/viem%402.58.1))
> - **2.58.1 (#5597)** — los clientes socket (WS/IPC) que agotan los reintentos cierran su socket al descartarse. **Por qué importa**: el worker es de larga vida y un socket fantasma del transporte WS del operador es tráfico que nadie audita. ([fuente](https://github.com/wevm/viem/releases/tag/viem%402.58.1))
> - **Supply chain (relevancia alta para una wallet)** — sin advisory de `viem` core, pero **tres typosquats activos** en el namespace: [GHSA-88qj-pvmg-2jvm](https://github.com/advisories/GHSA-88qj-pvmg-2jvm) (`viem-multichain`), [GHSA-rhm2-cc4p-vfxq](https://github.com/advisories/GHSA-rhm2-cc4p-vfxq) (`verify-contract-viem`), [GHSA-pm4g-83cj-7858](https://github.com/advisories/GHSA-pm4g-83cj-7858) (`@wrenfield/viem`). Regla: solo `viem` exacto; cualquier paquete `*viem*` distinto en el lockfile es un incidente, no una dependency.
> - **N/A para Ronin**: deprecación `areonNetwork` → `areum` (2.58.1, #5519); `validateSiweMessage` asume `https` en EIP-4361 (2.58.3 — territorio de la skill `siwe-authentication`); OP Stack upgrade 22 "Lagoon" (2.58.4).
>
> **Refresh 2026-11-17 (incremental — método + versión).** Verificado contra `apps/worker/src/**` y contra la doc oficial; lo que no tenía fuente primaria salió de la skill.
>
> **Versión.** El repo pinnea `viem` **2.57.16** en los cuatro paquetes (`apps/worker`, `apps/web`, `packages/shared`, `contracts`); última estable **2.58.4** (2026-11-21). Sin breaking changes entre el pin y la última estable; lo relevante de 2.58.1–2.58.4 está en el refresh de 2026-11-24 ([releases](https://github.com/wevm/viem/releases)).
> - **2.58.0 (#5543)** — `prepareTransactionRequest` espera el nonce del `nonceManager` **en paralelo** con el resto de params, y `estimateFeesPerGas` pide bloque y priority fee en paralelo cuando la chain no declara fee hooks (el caso de `selectChain`). **Por qué importa con miles de concurrentes y una sola firmante**: el envío es secuencial (§ 3), así que cada ms de `prepare` se paga en toda la cola. ([fuente](https://github.com/wevm/viem/releases/tag/viem%402.58.0))
> - **2.58.0 (#5543)** — `withCache` y la caché EIP-1559 de `prepareTransactionRequest` quedan **acotadas**; antes crecían una entrada por client. **Por qué importa**: el worker es de larga vida y esa fuga acaba en RSS creciente, no en un error visible. ([fuente](https://github.com/wevm/viem/releases/tag/viem%402.58.0))
> - **2.58.0 (#5543)** — `waitForTransactionReceipt` ya no arranca el polling si el `timeout` disparó durante la primera lectura del receipt (antes quedaba polling huérfano); `2.57.18` (#5443) añade `signal` para abortar la espera. **Por qué importa**: los waits del reaper y del VRF (§ 5) usan `timeout` y dejan polling vivo con 2.57.16. ([fuente](https://github.com/wevm/viem/releases/tag/viem%402.57.18))
> - **Deprecación** — entry points `viem/public` y `viem/contract`: migrar a `import { ... } from 'viem'` antes de v3 ([CHANGELOG](https://github.com/wevm/viem/blob/main/CHANGELOG.md)). `apps/worker/src/operator/**` ya importan desde `'viem'`.
> - **2.57.20 (#5515)** — `publicKeyToAddress` lanza `InvalidPublicKeyError` en claves comprimidas en vez de derivar una dirección incorrecta en silencio. `viem` no tiene advisories publicados ([security advisories](https://github.com/wevm/viem/security/advisories), consultado 2026-11-17).
>
> **Método — drift corregido en este refresh.**
> - **Block time Ronin = ~2 s** ([doc oficial](https://docs.roninchain.com/developers/network/)), no 100-200 ms. Coincide con `RON_SECONDS_PER_BLOCK = 2` (`events/listener-recovery-strategy.ts`) y con los `150s @ 2s` de `contracts/contracts/CryptoDuelsVaultAdmin.sol`. Se retiran todas las referencias a "250 ms = 1 bloque".
> - **`GET https://api.roninchain.com/gas/suggestion` → 404** (`no Route matched with those values`, probado 2026-11-17). El camino que corre es `publicClient.estimateFeesPerGas()` + `enforceOperatorGasCaps` (§ 4).
> - **El Vault no expone `setOperator()`**: el rol es `OPERATOR_ROLE` de AccessControl (`_grantRole(OPERATOR_ROLE, _operator)` en `CryptoDuelsVaultSkill.sol`). La rotación es `grantRole`/`revokeRole` desde el holder de `DEFAULT_ADMIN_ROLE` (§ 11), y `apps/worker/src/operator/abi/vault.ts` no incluye ninguna función de administración.
> - **Proveedores RPC** — la [lista oficial](https://docs.roninchain.com/developers/tools/node-providers) nombra Conduit (core/preferred), Alchemy, Chainstack, dRPC, Moralis (sin WS), Tatum y Tenderly. Dwellir y QuickNode dejan de citarse como opciones documentadas.
> - **`effect` pin real `4.1.2`** (no `rc.115`) — **ahora 4.1.4** (refresh 2026-12-01, `apps/worker/package.json`). `Effect.race`/`raceFirst`/`raceAll` solo interrumpen al perdedor desde **4.1.3** ([#10367](https://github.com/Effect-TS/effect/pull/10367)): el pin del repo ya está en o por encima del floor, así que la advertencia de 4.1.2 queda retirada (§ 6.6).

# Operator Wallet Management

## 1. Operator Architecture

Pipeline as it runs in `apps/worker/src/operator/`:

```
matchmaking event → volume cap (only createDuel:* ids) → NonceQueue.enqueue()
  → dequeue: nonce = currentNonce → execute(nonce) [estimate gas + send]
  → currentNonce++ only after the broadcast returns a hash
  → caller waits the receipt (timeout 30s reaper / 120s VRF) → nonceQueue.confirm(nonce)
         on "nonce too low" → NonceQueue.sync() + retry the item (max 3) → reject
```

Single sequential worker, one tx at a time — no burst concurrency (§ 3). Receipt polling uses the client's `pollingInterval` (250 ms by default, `RONIN_POLLING_INTERVAL_MS`, min 50); with ~2 s blocks that is ~8 polls per block, so § 17 explains when to raise it.

The operator is the only EOA holding `OPERATOR_ROLE` on the Vault (`createDuel`, `requestDuelSeed`, `resolveSkillDraw`, `emergencyCancel`). It pays the VRF fee in RON from its own balance. Players never sign individual duel transactions.

---

## 2. viem Setup for Ronin

```typescript
import { createWalletClient, createPublicClient, http, defineChain, parseGwei } from 'viem';
import { privateKeyToAccount, nonceManager } from 'viem/accounts';

export const ronin = defineChain({
  id: 2020,
  name: 'Ronin',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: { default: { http: [process.env.RONIN_RPC_URL!] } },
  fees: { defaultPriorityFee: parseGwei('20') }, // HARD floor — below = dropped (confirmado post-L2)
});

const account = privateKeyToAccount(`0x${process.env.OPERATOR_PRIVATE_KEY!}`, { nonceManager });
export const walletClient = createWalletClient({ account, chain: ronin, transport: http() });
export const publicClient = createPublicClient({ chain: ronin, transport: http() });
```

**Real factory: `apps/worker/src/operator/clients.ts`.** `createClients(cfg)` builds `publicClient` + `walletClient` from `RONIN_RPC_URL`, with `fallback()` when `RONIN_RPC_FALLBACK_URLS` lists more endpoints, and `selectChain()` throws on an unsupported `CHAIN_ID` (2020 Ronin / 202601 Saigon / 31337 Hardhat) instead of silently signing for the wrong chain. `verifyChainId()` runs at boot and `process.exit(1)` on mismatch; `startChainIdWatch()` re-checks periodically and reports drift once per episode.

**Boot line `rpc:endpoints` (KG-B residual, JD-B-004):** every boot logs one canonical line answering "is failover configured and well-formed?" — host-only endpoints (never full URLs: providers embed API keys in the path), the EFFECTIVE post-dedupe fallback count, the ws state, and, when a dashboard value is malformed, a `droppedInvalid` field listing each reason at **WARN** level. Grep `action:rpc:endpoints` in Axiom; a WARN there means a typo'd env. There is no re-enable and no runtime re-validation: fix the env and restart.

**Gas floor:** `fees: { defaultPriorityFee: parseGwei('20') }` on both chain definitions, plus `enforceOperatorGasCaps()` at the send layer (§ 4 § 6.6). The chain-level `defaultPriorityFee` is the floor; the clamp is what makes it a guarantee.

**RPC providers:** use one from the [official list](https://docs.roninchain.com/developers/tools/node-providers) (consultado 2026-11-17) — Conduit (Ronin's core/preferred provider), Alchemy, Chainstack, dRPC, Moralis (no WebSocket), Tatum, Tenderly. Skynet no longer appears there; the public `https://api.roninchain.com/rpc` is a dev/default fallback, not production capacity. No published per-provider rate limit is a hard figure — size `RONIN_POLLING_INTERVAL_MS` and the fallback list against your own plan.

Full setup with testnet config: see [`references/operator-examples.md`](./references/operator-examples.md) § operator-setup.ts

---

## 2.5. Production Architecture (CryptoDuels Implementation)

The operator wallet lives in `apps/worker/src/operator/` (8 source modules, each with its own test suites):

| Module | Role | Key API |
|--------|------|---------|
| `clients.ts` | viem client factory (HTTP + optional WS), chain selection, fail-fast chain check | `createClients()`, `verifyChainId()`, `startChainIdWatch()`, `resolvePollingIntervalMs()` |
| `nonce-queue.ts` | Sequential nonce queue (single worker, FIFO) | `NonceQueue.sync()`, `.enqueue(id, execute)`, `.drain()`, `.recoverStuckTransactions()`, `.confirm(nonce)` |
| `effect-operator-resilience.ts` | Typed errors + retry schedule + pre-send simulation | `sendOperatorTransaction()`, `simulatePreSend()`, `buildOperatorRetrySchedule()`, `enforceOperatorGasCaps()` |
| `volume-cap.ts` | Redis atomic counter with TTL (single Lua script) | `VolumeCap.checkAndIncrement()`, `evaluateVolume()` |
| `balance-monitor.ts` | 4-tier RON balance, debounced, 60 s poll | `OperatorBalanceMonitor.start()`/`.stop()`/`.check()`, `.evaluateTier()`, `servableDuels()` |
| `nonce-persist.ts` | Redis inflight persistence (BigInt→string) | `persistInflight()`, `recoverInflight()`, `clearInflight()` |
| `rbf.ts` | BigInt RBF gas bumping (1100n/1000n) | `bumpGas()`, `enforceGasCaps()` |
| `redact-rpc.ts` | RPC URL redaction for logs | `redactRpcUrl()` |

Wiring lives outside the folder: `bootstrap.ts` builds the `NonceQueue`, calls `sync()` before the event listener starts and runs `recoverStuckTransactions()` after reconciliation; `infra/bootstrap-runtime.ts` does `nonceQueue.attachRedis(redis)` + `nonceQueue.setVolumeCap(new VolumeCap(redis))` when Redis is up (without Redis the cap is not armed — see § 10.4).

**Data flow (what actually runs):**
```
enqueue(id, execute) → volume cap (createDuel:* only) → processNext()
  → nonce = currentNonce → execute(nonce) → currentNonce++ → resolve(hash)
  → persistInflight() only if gasParams+inflightMeta were provided (see § 3.5)
  → caller: waitForTransactionReceipt → nonceQueue.confirm(nonce) → clearInflight()
```

**Key design decisions:**
- **Fail-closed volume cap** (ADR 0008): Redis failure → reject createDuel (consistency over availability when funds at risk).
- **Sequential nonce**: No burst concurrency. One nonce at a time. `NonceQueue` is a single worker that processes items FIFO.
- **Effect-based resilience**: All operator ops wrapped in `Effect` with typed errors (`OperatorTransientRpcError`, `OperatorDeterministicRevertError`, `OperatorSimulationError`, `OperatorTimeoutError`).
- **Fixed gas for cancel tx**: Native self-send (0-value, no calldata) = exactly 21,000 gas. No `estimateGas` needed.

---

## 3. Nonce Management

| Strategy | Use Case | Pros | Cons |
|---|---|---|---|
| viem `nonceManager` | Single-process (`createClients` uses it) | Built-in, no infra | In-process only, lost on crash |
| Redis `INCR` | Several workers signing from one EOA | Atomic across processes | Needs fencing so two workers never share an EOA |
| Single sequential queue | **What runs today** | Correct by construction, one tx at a time | Throughput limited by per-tx latency |

**Key rules (verified against `nonce-queue.ts`):**
- **Startup**: `NonceQueue.sync()` runs `getTransactionCount({ blockTag: 'pending' })` and adopts it as `currentNonce`; `bootstrap.ts` exits the process if sync fails, so the operator never signs with an unverified nonce.
- **Nonce is assigned at dequeue time**, `nonce = this.currentNonce`, and `currentNonce++` only after `execute(nonce)` returned a hash. A throw never burns a nonce (that is the invariant behind rule "estimate before nonce" — the estimate happens inside `execute`, before the send).
- **`nonce too low` / `nonce has already been used`**: re-`sync()`, re-queue the item at the front, `MAX_NONCE_RETRIES = 3`. If the re-sync itself fails the item is rejected instead of being retried with a stale nonce.
- **One tx at a time**: no burst concurrency, so nonce N+1 can never be in flight while N is stuck. The trade-off with thousands of concurrent players is § 12: throughput is per-tx latency, not parallelism.
- **No Redis nonce counter exists in this repo.** `reserveNonce`/`syncNonceFromChain` are not symbols in `apps/worker/src`; Redis stores inflight entries (§ 3.5) and the hourly counter (§ 10) only.

```typescript
// Startup sync as it runs — before the event listener starts
try {
  await nonceQueue.sync(); // getTransactionCount({ blockTag: 'pending' })
} catch (err) {
  logger.error('nonce:sync_failed', { error: String(err) });
  process.exit(1); // never sign with an unverified nonce
}
```

**If you ever run two workers on the same EOA**, the sequential queue is no longer enough: `currentNonce` is in-process state. The correct move is a Redis `INCR` counter plus patching the second worker's nonce (multi-worker fencing, see `concurrency-patterns`), not a second queue.

> **Gotcha viem #3142**: versions before 2.49 consumed a nonce slot even when `estimateGas` failed. The repo is at 2.57.16, so this is history — but the invariant "assign the nonce only when the send is about to happen" still matters here because `currentNonce++` follows a successful broadcast.

Queue internals, RBF and gap recovery: see [`references/nonce-queue.md`](./references/nonce-queue.md)

---

## 3.5. In-Flight Persistence (NoncePersist)

The storage layer for crash recovery is `nonce-persist.ts`. Whether anything actually lands there is a separate question — see the gap note at the end of this section.

```
Key: operator:inflight:{nonce}
Value: { hash, to, data, maxFeePerGas, maxPriorityFeePerGas, submittedAt }
TTL: 3600s (1 hour)
```

**BigInt serialization**: `maxFeePerGas` and `maxPriorityFeePerGas` are stored as JSON strings (AGENTS.md rule) and parsed back with `BigInt(obj.maxFeePerGas)`. `recoverInflight()` walks `SCAN MATCH operator:inflight:* COUNT 100` until the cursor returns `"0"` — an earlier bug treated the cursor as a string forever, so startup recovery never returned.

**Persist timing**: inside `processNext`, after a successful broadcast and before `currentNonce++`.

> **Known gap (verified 2026-11-17):** the persist branch requires `QueuedTx.gasParams` **and** `QueuedTx.inflightMeta`, and `enqueue(id, execute)` never populates them — the code comment marks the branch as unreachable through the public API. In practice **nothing is persisted today**: a crash leaves no `operator:inflight:*` keys, `recoverStuckTransactions()` finds an empty map and cancels nothing, and gaps are left to the duel reaper. Either populate `inflightMeta` at the call site (the queue API already accepts it) or drop the persistence path — a recovery path that silently never arms is worse than none, because it looks like coverage.

---

## 4. EIP-1559 Gas on Ronin

| Parameter | Value | Notes |
|---|---|---|
| `baseFee` on Ronin L2 | ~1 gwei | Comment on `enforceOperatorGasCaps`: viem returns `maxFee ≈ 2-3 gwei` on L2; the 20 gwei floor pushes priority above it |
| `maxPriorityFeePerGas` floor | **20 gwei** | `GAS_FLOOR_PRIORITY_FEE` + `fees.defaultPriorityFee` (§ 2). Below it the tx is dropped |
| `maxPriorityFeePerGas` cap | 100 gwei | `MAX_PRIORITY_FEE_CAP` (`rbf.ts`) |
| `maxFeePerGas` cap | 200 gwei | `GAS_FEE_CAP` / `MAX_FEE_CAP` |
| Block time | **~2 s** ([doc oficial](https://docs.roninchain.com/developers/network/)) | Receipt latency is bounded by this, not by `pollingInterval` (§ 17) |
| `estimateGas` buffer | ×1.2 | `GAS_MULTIPLIER` in `vrf/oracle-service.ts`, with a `3_500_000n` fallback when the estimate throws (forge measured ~2.7M for a real fulfilment) |
| Cancel tx gas | 21 000, fixed | Native self-send, no calldata (`CANCEL_TX_GAS`, § 6) |

**Gas path that runs:** `publicClient.estimateFeesPerGas()` → `enforceOperatorGasCaps()` → send. The clamp is not cosmetic: on L2 the base fee is ~1 gwei, so viem's `maxFeePerGas` can come back **below** the 20 gwei priority floor, and `maxPriorityFeePerGas > maxFeePerGas` makes viem reject the tx. `enforceOperatorGasCaps` raises `maxFeePerGas` to at least the priority fee.

```typescript
import { enforceOperatorGasCaps } from './effect-operator-resilience.js';

const fees = await publicClient.estimateFeesPerGas();          // EIP-1559, per block
const gasParams = enforceOperatorGasCaps({
  maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
  maxFeePerGas: fees.maxFeePerGas,
});
```

The old `GET https://api.roninchain.com/gas/suggestion` is **dead**: it answers `404 "no Route matched with those values"` (probed 2026-11-17). Do not reintroduce it; nothing in the worker calls it.

> **Punto de atención (verificado en código):** the 20 gwei floor is enforced on the cancel path (`sendCancelTx` → `enforceOperatorGasCaps`) and on RBF (`bumpGas` → `enforceGasCaps`), and partially by `fees.defaultPriorityFee` on the chain. The **VRF fulfilment path** (`vrf/oracle-service.ts`) passes `estimateFeesPerGas()` straight to `writeContract` and only falls back to `parseGwei('20')` when the estimate **throws**. If the node ever answers a priority fee under 20 gwei without throwing, that tx goes out under the floor. Check the effective fee against `parseGwei('20')` there, or route it through `enforceOperatorGasCaps`.

**Gas precision (viem ≥ 2.55.10, #4862):** `estimateFeesPerGas` used `Math.ceil` on the base fee multiplier (`1.09` → `1.10`) and now uses `Math.round` ([release](https://github.com/wevm/viem/releases/tag/viem%402.55.10)). **NEVER** hardcode `gasPrice` or `gasLimit`: estimate and clamp, or use `estimateFeesPerGas()`.

---

## 5. Transaction Lifecycle

```
caller calls nonceQueue.enqueue(id, execute)
    │
    ▼
volume cap (createDuel:* only) ──► rejected/degraded → throw, no nonce burned
    │
    ▼
processNext(): nonce = currentNonce → execute(nonce)
    │        (inside execute: simulate/send with sendOperatorTransaction → Effect.retry)
    ├── throw ──► reject the item, currentNonce unchanged
    └── hash ──► currentNonce++ → resolve(hash)
    │
    ▼
caller: waitForTransactionReceipt({ hash, timeout })   // 30s reaper, 120s VRF fulfil
    ├── status 'success' ──► nonceQueue.confirm(nonce) (clears inflight) + update state
    ├── status 'reverted' ──► log, never retry (deterministic failure)
    └── timeout / throw ──► the caller decides: reaper re-attempts, VRF logs and drops
```

```typescript
// As it runs in vrf/oracle-service.ts and duels/duel-reaper-attempts.ts
const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 120_000 });
// pollingInterval comes from the client factory (§ 2), not from the call site.
```

Two things this gets right, and one risk it leaves open:

- **`currentNonce` never runs ahead of the chain by more than the one tx in flight**, because the increment happens after the broadcast.
- **No `onReplaced` handler is used today.** A replacement (RBF or an external actor on the same EOA) is noticed by the re-sync path (§ 7) and by the receipt lookup itself, not by a callback.
- **A `timeout` does not cancel the send.** With `viem` 2.57.16 a `waitForTransactionReceipt` whose timeout fires during the first receipt read can leave the poll loop running (§ refresh: fixed in 2.58.0; `signal` exists from 2.57.18). Over thousands of concurrent duels those orphan pollers add up to steady RPC traffic that nobody is awaiting.

> **viem ≥ 2.55.11 (#4949)** — `waitForTransactionReceipt` uses `withRetry` internally; a throw inside a retry/`shouldRetry` callback used to hang the promise forever, consuming the nonce without a result. If you add an `onReplaced` or interceptor callback, never let it throw: `try/catch` + `logger.error`.

Full sender with the VRF fee: see [`references/operator-examples.md`](./references/operator-examples.md) § tx-sender

---

## 6. Replace-by-Fee (RBF)

**EIP-1559 minimum bump**: the replacement must raise `maxPriorityFeePerGas` **at least 10%** over the replaced tx; nodes compare new vs pending (`https://eips.ethereum.org/EIPS/eip-1559`). A `maxFeePerGas` ~30% higher is the practical margin that absorbs base-fee drift while the replacement waits in the pool.

**Gas bump strategies:**

| Strategy | maxPriorityFeePerGas | maxFeePerGas | Use Case |
|---|---|---|---|
| Percentage (minimum) | `old × 1.1` | `old × 1.1` | EIP-1559 hard floor |
| Higher margin | `old × 1.1` | `old × 1.3` | Absorbs base-fee spikes while the replacement sits |
| Time-based escalation | 1.1 @ 60s, 1.3 @ 120s, 1.5 @ 300s | same factor sequence | Automated tiers |
| Hard cap | `min(bumped, 100 gwei)` | `min(bumped, 200 gwei)` | Prevent overpay |

The repo implements the **first row** (`rbf.ts`, § 6.5): 1.1× on **both** fields. Two consequences worth knowing before you write an RBF loop:

- **`bumpGas` is relative, not absolute.** Feeding it the *original* params twice gives you +10% once more, not +21% over the tx already in the pool. Always bump from the params of the last submitted attempt; with the current code that means persisting the bumped params yourself (§ 3.5).
- **+10% on `maxFeePerGas` is the floor, not the margin.** If the base fee rises more than 10% before the replacement is accepted, the node answers `replacement transaction underpriced` and the retry with identical params can never succeed (§ 7).

**Speed-up** (same nonce, bumped fees): resubmit same `data`, `to`, `value` with new gas.
**Cancel** (self-send, same nonce, 0 value, **fixed gas**):
```typescript
// Native transfer to self: exactly 21,000 gas (Ethereum Yellow Paper §104)
// No calldata → no estimateGas needed
const CANCEL_TX_GAS = 21_000n;
await walletClient.sendTransaction({
  chain: publicClient.chain,
  account: operatorAddress,
  to: operatorAddress,          // self-send
  value: 0n,
  nonce: stuckNonce,
  gas: CANCEL_TX_GAS,
  ...enforceOperatorGasCaps(await publicClient.estimateFeesPerGas()),
});
```

**Nonce queue cancel** (`recoverStuckTransactions`): In `NonceQueue.recoverStuckTransactions()`, cancel txs are sent via `Effect.runPromise(sendOperatorTransaction(...))` — using the Effect resilience layer for error classification and retry.

Full RBF implementation: see [`references/nonce-queue.md`](./references/nonce-queue.md) § RBF

---

## 6.5. Replace-By-Fee — Production Implementation (BigInt)

The actual RBF module (`rbf.ts`) uses **pure BigInt math — zero floating point**:

```typescript
const RBF_BUMP_FACTOR_NUMERATOR = 1100n;  // 1.1× (10% bump)
const RBF_BUMP_FACTOR_DENOMINATOR = 1000n;
const MAX_PRIORITY_FEE_CAP = parseGwei('100'); // 100 gwei hard cap
const MAX_FEE_CAP = parseGwei('200');            // 200 gwei hard cap

function bumpGas(oldParams: GasParams, factor = 1100n): GasParams {
  const bumpedPriority = (oldParams.maxPriorityFeePerGas * factor) / 1000n;
  const bumpedFee = (oldParams.maxFeePerGas * factor) / 1000n;
  return enforceGasCaps({ maxPriorityFeePerGas: bumpedPriority, maxFeePerGas: bumpedFee });
}
```

**Caps**: `maxPriorityFeePerGas ≤ 100 gwei`, `maxFeePerGas ≤ 200 gwei`. Applied after bump. Also clamps values already above cap (post-RBF sanity).

---

## 6.6. Effect-Based Resilience Layer

All operator wallet operations are wrapped in **Effect** for typed error handling and retry composition. The module `effect-operator-resilience.ts` defines:

| Typed Error | When Raised |
|-------------|-------------|
| `OperatorTransientRpcError` | Network errors: ECONNRESET, ETIMEDOUT, rate limit, RPC codes -32005/-32009, timeout, socket hang up |
| `OperatorDeterministicRevertError` | Execution errors: "execution reverted", "call revert exception", "insufficient funds", ContractFunctionExecutionError |
| `OperatorSimulationError` | Pre-send simulation fails with revert data |
| `OperatorTimeoutError` | A timeout cause reached the classifier (the caller wrapped the effect in `Effect.timeout`; `sendOperatorTransaction` itself does **not** impose a timeout) |

**Retry schedule** (`buildOperatorRetrySchedule`, used by sync, balance monitor and tx send):
- Default 3 total attempts (`DEFAULT_OPERATOR_RETRY_MAX = 3`), `Schedule.recurs(3)`
- Delay: `min(base * 2^attempt, maxDelay) * (0.5 + random * 0.5)` — base 500 ms, max 10 000 ms
- Callers tighten it: nonce sync uses base 500/max 5 000, balance check retries twice

> **Effect pin `4.1.4` — the race-loser interrupt is effective (≥ 4.1.3, [#10367](https://github.com/Effect-TS/effect/pull/10367)); latest stable 4.1.7.** The pin must never drop below 4.1.3: in older versions a `Effect.timeout(Duration.millis(15_000))` wrapped around a hung RPC send can return while the underlying attempt keeps running — and because the queue is serial (`processing = true`, § 3), that orphan holds every duel behind it. **Why it matters at thousands of concurrent players**: one single signer, one serial queue, so a hung attempt is not one slow tx, it is a global stall.

**Gas clamping** (`enforceOperatorGasCaps`): enforces the 20 gwei priority floor and raises `maxFeePerGas` to at least the priority fee when the L2 base fee would leave `maxFeePerGas` below it (viem rejects otherwise). `enforceGasCaps` (in `rbf.ts`) caps priority at 100 gwei and `maxFeePerGas` at 200 gwei.

**Pre-send simulation** (`simulatePreSend`):
- Runs `simulateContract` before `sendTransaction`
- Catches reverts early (saves gas) and classifies as `OperatorSimulationError` with extracted revert data

**Revert data extraction** (`extractRevertData`):
- Walks viem error cause chain (bounded to 5 depth)
- Falls back to `Error(string)` selector `0x08c379a0` when RPC omits revert data

All operator sends follow this pattern:
```typescript
sendOperatorTransaction(
  Effect.tryPromise({ try: () => walletClient.sendTransaction({...}), catch: (e) => e }),
  'createDuel',
)
// → retries while isTransientOperatorError(err) (3 attempts)
// → classifies: deterministic revert, timeout cause, or transient
// → does NOT add a timeout of its own: wrap with Effect.timeout if the caller needs one
```

---

## 7. Error Classification

| Error / Code | Action | Retry? |
|---|---|---|
| `nonce too low` / `nonce has already been used` | `NonceQueue.sync()` + re-queue at front (`MAX_NONCE_RETRIES = 3`) | Yes (with new nonce) |
| `replacement transaction underpriced` | Listed as **transient** (`TRANSIENT_PATTERNS`): it is retried 3× with the *same* params, which can never satisfy the node. Bump fees (§ 6) or cancel instead | Retried today, but cannot succeed as-is |
| `execution reverted` / `ContractFunctionExecutionError` | `OperatorDeterministicRevertError` + `extractRevertData`, log and discard | **NO** |
| `insufficient funds` | Classified deterministic → alert + stop sending | NO — wait for top-up |
| `gas too low` | Re-estimate with the ×1.2 buffer (VRF path) | Yes |
| Receipt timeout | The caller decides: reaper re-attempts, VRF logs | Depends on caller |
| RPC 429 / `-32005` / `-32009` / `ECONNRESET` / `socket hang up` | `OperatorTransientRpcError`, Effect retry | Yes |

**Backoff as implemented:** `min(500ms * 2^attempt, 10_000ms) * (0.5 + random * 0.5)` via `buildOperatorRetrySchedule` — not a flat `rand()` added after the exponential.

**Mid-saga failures.** When `createDuel` fails halfway through a saga, the queue's job is only to reject the item without burning the nonce; putting the duel back, refunding the escrow or cancelling belongs to the saga (see `saga-orchestration`) and to the reaper. An operator that runs out of RON mid-saga is the case that makes both paths meet: new sends stop (§ 9.2 pause) while the existing duels still need `resolve`/`cancel` — which is why those ids are exempt from the volume cap (§ 10.3) but **not** from `insufficient funds`.

---

## 8. Stuck Transaction Recovery

**What `recoverStuckTransactions()` actually does** (called best-effort from `bootstrap.ts` after `reconcileDuelState`; a failure logs `nonce:stuck_recovery_failed` and does **not** abort boot):

1. `recovery()` → `recoverInflight(redis)` (empty today, see § 3.5). Returns `0` immediately when there is nothing to recover.
2. `sync()` → `getTransactionCount({ blockTag: 'pending' })` is the true chain nonce, **including pool txs**. There is no mempool introspection: the RPC gives you a count, not a list.
3. Drop every recovered nonce **below** `chainNonce` (already mined), keep the highest above it as `lastNonce`.
4. For each nonce in `[chainNonce .. lastNonce]` that is **not** in Redis (a hole), send a cancel one at a time — `sendCancelTx` with `CANCEL_TX_GAS = 21_000n` and `enforceOperatorGasCaps(estimateFeesPerGas())`.

```
for nonce in [chainNonce .. lastNonce]:
    if nonce in recovered: continue      // still in flight, not a hole
    else: sendCancelTx(nonce)            // 0-value self-send, 21k gas, current fees
```

There is **no speed-up branch** in recovery and **no admin endpoint** (`POST /admin/recover-nonce` does not exist). A nonce tracked in Redis is assumed alive; bumping it is a manual decision taken with the RBF rules in § 6.

**Sequential processing**: the first cancel (lowest hole) unblocks the rest; never send a higher nonce hoping the hole fills itself. Two cancels for the same nonce are one too many — the second one fails with `nonce too low`/`replacement underpriced` depending on the pool state, and burns a retry budget.

Full recovery playbook: see [`references/nonce-queue.md`](./references/nonce-queue.md) § recovery

---

## 9. RON Balance Monitoring & Alerts

Operator needs RON for `createDuel` gas + the VRF fee it forwards. Running out halts duel creation. **Polling**: `setInterval` 60s on `getBalance` — not `watchBlocks`: balance is a number that changes on sends you already know about, so a block subscription buys nothing and pins the WS RPC connection open.

### 9.1 4-Tier Implementation with Debounce

Production uses `OperatorBalanceMonitor` class with **debounced transitions** (not instant):

```typescript
class OperatorBalanceMonitor {
  static evaluateTier(balanceWei: bigint): BalanceTier {
    if (balanceWei >= parseEther('5')) return 'HEALTHY';
    if (balanceWei >= parseEther('1')) return 'WARNING';
    if (balanceWei >= parseEther('0.1')) return 'CRITICAL';
    return 'EMERGENCY';
  }
}
```

**Tier thresholds:**

| Tier | Operator RON | Action |
|---|---|---|
| HEALTHY | ≥ 5 | Normal operation |
| WARNING | < 5 | Log warning, no action |
| CRITICAL | < 1 | Log error, monitor |
| EMERGENCY | < 0.1 | Trigger callback → caller pauses matchmaking |

**Debounce logic**: Only acts after **2 consecutive checks** in the same tier. Tracks `lastObservedTier` vs `committedTier` with a `consecutiveAgree` counter. Prevents flickering on RPC fluctuation.

**Polling**: `setInterval` 60,000ms (`POLL_INTERVAL_MS`), first check fires immediately, timer is `.unref()`'d so it never keeps the process alive. On an RPC failure it logs `balance:check_failed` and returns the **last committed** state without changing anything — a monitor that flips to CRITICAL because of a timeout is a monitor nobody trusts.

### 9.2 Auto-Pause on EMERGENCY

At < 0.1 RON: set `matchmakingPaused = true`; new `JOIN_QUEUE` returns `SERVICE_TEMPORARILY_UNAVAILABLE`; in-progress duels continue (their nonce is already assigned); auto-resume above WARNING (5 RON). Why not pause at CRITICAL? With the measured cost (§ 9.3), 1 RON buys ~450 fulfilments and 0.1 RON buys ~45 — CRITICAL still has a working day, EMERGENCY does not.

### 9.3 VRF Reserve + Invariant

- **Measured cost per fulfilment: `0.002226` RON** (`MEASURED_FULFILMENT_COST_WEI`, median of four real fulfilments on Saigon, 2026-11-16 — `docs/runbooks/vrf-fee-calibration.md`). Re-measure after any change to the fulfilment path; the constant is the unit that makes the balance meaningful.
- `servableDuels(balanceWei, costWei = MEASURED_FULFILMENT_COST_WEI)` returns how many fulfilments the balance still pays for (`0` on a zero/negative cost instead of dividing by zero). It is what the tier logs report.
- Reserve needed: `MEASURED_FULFILMENT_COST_WEI × (pendingVrf + 10)`, where `pendingVrf` is the in-memory map in `duels/state.ts` — there is no Redis `duels:pending_vrf` set. Alert if `vaultBalance < reserveNeeded`.
- USDC invariant: `balanceOf(vault) == sum(balances) + sum(escrows)` — any mismatch → pause + full audit (NOT just an alert).

### 9.4 Dashboard Gauges

`operator.ron_balance`, `vault.ron_balance`, `operator.tx_per_hour`, `operator.projected_runway_hours`, `operator.alert_tier` (0–3), `operator.matchmaking_paused` (0/1). None of these gauges exist yet — the monitor logs tiers and `duelsServable`; emit the gauges when a metrics backend is wired.

Full implementation (thresholds eval, webhookAlert, VRF runway calc, error tracking integration): see [`references/balance-monitoring.md`](./references/balance-monitoring.md)

---

## 10. Volume Caps

Volume caps prevent runaway operator spending if a bug causes tx spam. Without caps, a matchmaking loop bug could drain the wallet in minutes.

### 10.1 Configuration

| Parameter (`VolumeCap` constructor) | Default | Description |
|---|---|---|
| `maxPerHour` | 100 | Max `createDuel` txs per rolling hour |
| `warningPct` | 80 | Log `WARNING` at this % of the cap |

### 10.2 Redis Counter with Lua Script (Atomic)

Production uses a **single Lua script** (not separate INCR+EXPIRE) for atomicity:

```lua
local c = redis.call('INCR', KEYS[1])
if c == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return c
```

- Key: `cryptoduels:operator:createDuel:count`
- TTL: 3600 s **+ up to 3 s jitter** (`withJitter(TTL_SECONDS)`), applied atomically only on first increment (`count === 1`)
- **Fail-closed (ADR 0008)**: Redis failure → `DEGRADED`, reject createDuel. Consistency over availability when funds are at risk.
- **Hard cap**: `count > maxPerHour` (default 100) → `CAP_EXCEEDED`
- **Warning**: `count >= floor(maxPerHour * warningPct / 100)` (default 80) → `WARNING`, still allowed
- Atomic: one Lua script, so INCR and EXPIRE cannot race across instances.

### 10.3 Integration with Transaction Lifecycle

The check lives **inside `NonceQueue.enqueue()`**, not in the caller:

```
nonceQueue.enqueue('createDuel:<duelId>', execute)
  → checkAndIncrement()  ── CAP_EXCEEDED / DEGRADED ──► throw, nothing queued, no nonce burned
  → processNext(): nonce → execute(nonce) [estimate + send]
```

The cap only applies to ids prefixed `createDuel:` — **cancels and resolutions are never capped** (a cap that blocks your cleanup path turns a spending bug into locked funds). If the send fails after the increment, the count stays inflated; that is accepted (safety mechanism, not billing) and the TTL resets hourly.

### 10.4 Configuration and the Redis dependency

```typescript
// infra/bootstrap-runtime.ts — only when Redis is connected
const volumeCap = new VolumeCap(redis);   // defaults: maxPerHour 100, warningPct 80
nonceQueue.setVolumeCap(volumeCap);
nonceQueue.attachRedis(redis);
```

**There are no env vars for this today**: `MAX_CREATE_DUEL_PER_HOUR`, `VOLUME_CAP_WARNING_PCT`, `ALERT_WEBHOOK_URL` and `PAGERDUTY_ROUTING_KEY` appear nowhere in `apps/worker/src`. The cap is a constructor default, so tuning it means a call-site change and a deploy. If a cap has to move during an incident, that is the gap to close first. Without Redis the cap is simply **not armed** — the fail-closed path only exists when the datastore does, so treat a Redis-less worker as "no spend cap".

Full implementation (evaluateVolume, checkAndIncrement): see [`references/balance-monitoring.md`](./references/balance-monitoring.md)

---

## 11. Key Storage & Rotation

**Storage tiers:**

| Tier | Method | Use | Risk |
|---|---|---|---|
| Dev | `OPERATOR_PRIVATE_KEY` env var | Local only | Plain text in env |
| Prod minimum | Railway sealed variable | CI/CD | Accessible via Railway API |
| Recommended | AWS KMS + `@aws-sdk/client-kms` | Production | Key never leaves KMS |
| Maximum | HSM (Hardware Security Module) | High-value | Cost + complexity |

**Key rotation = role rotation, not `setOperator()`.** The Vault uses AccessControl and the Vault does **not** expose `setOperator` (`_grantRole(OPERATOR_ROLE, _operator)` at initialize; `apps/worker/src/operator/abi/vault.ts` has no admin functions). `OPERATOR_ROLE` is held by the worker EOA; `DEFAULT_ADMIN_ROLE` is held by the owner (Safe). So the zero-downtime rotation is:

```
1. Fund the new EOA with RON (gas + VRF reserve) and verify the balance on-chain
2. grantRole(OPERATOR_ROLE, newAddress)   — from DEFAULT_ADMIN_ROLE (Safe), not from the worker
3. Deploy / redeploy the worker with the new OPERATOR_PRIVATE_KEY
4. Confirm the new worker sends with the new `from` (logs: operator:account, nonce:sent)
5. revokeRole(OPERATOR_ROLE, oldAddress)  — only after step 4 is observed
6. Drain the old EOA to treasury; revoke the key from the secrets store
```

Critical: **grant before revoke, revoke only after the new worker is observed signing.** Revoking first leaves the window with no operator and duels stuck until the next redeploy. There is no `OperatorRotated` event to wait on — verify by reading `hasRole(OPERATOR_ROLE, newAddress)` and by watching the new worker's logs. Block confirmations: an L2 tx is included in ~2 s but finality on L1 takes ~12 minutes ([doc](https://docs.roninchain.com/developers/network/)); a role change is low-value and irreversible-ish, so wait for the receipt (`confirmations: 2`) and not for L1 finality.

The role also gates `requestDuelSeed`, `resolveSkillDraw` and `emergencyCancel` (`CryptoDuelsVault.sol`, `CryptoDuelsVaultSkill.sol`), so rotation moves all of them at once — that is why the grant-then-revoke ordering matters.

Procedure and script: see [`references/operator-examples.md`](./references/operator-examples.md) § key-rotation.ts

---

## 12. Hotspot Mitigation

| Hotspot | Mitigation | At Scale |
|---|---|---|
| **Vault contract** | Batch + async processing | Not shardable (single source of truth) |
| **Operator wallet** | Nonce queue (§ 3) | Several EOAs with separate `OPERATOR_ROLE` grants — never two workers on one EOA |
| **Popular tier queue** | Redis sorted set + `ZPOPMIN` | Partition per tier — already isolated |

**Pattern**: Identify → Queue/Batch → Shard (if domain allows) → Monitor. Anti-pattern: adding workers without fixing the shared resource.

---

## 13. Anti-Patterns

| Anti-Pattern | Correct Approach |
|---|---|
| Hardcoding `gasPrice` or `gasLimit` | Always `estimateGas()` + clamp to floor; usar `estimateFeesPerGas()` |
| `maxPriorityFeePerGas < 20 gwei` | Hard floor 20 gwei — confirmado post-L2; usar `defaultPriorityFee` en chain config |
| Usar `GET /gas/suggestion` | Endpoint muerto (404, probado 2026-11-17) — usar `estimateFeesPerGas()` + `enforceOperatorGasCaps` (§ 4) |
| Subir `pollingInterval` "porque el bloque es de 200 ms" | El bloque es ~2 s: 250 ms son ~8 polls/bloque. Subirlo, si procede, sube la latencia de detección; no hay que bajarlo (§ 17) |
| Llamar `vault.setOperator()` | No existe: `grantRole`/`revokeRole` de `OPERATOR_ROLE` desde `DEFAULT_ADMIN_ROLE` (§ 11) |
| Revocar el rol viejo antes de ver firmar al nuevo | Ventana sin operador: `createDuel`/`emergencyCancel` dejan de existir. Grant → observar → revoke (§ 11) |
| RBF con solo +10% en `maxFeePerGas` bajo congestión | 10% es el mínimo de EIP-1559; +30% absorbe el drift de base fee. Si el nodo dice `replacement underpriced`, reintentar los mismos params no sirve (§ 6, § 7) |
| Incrementing nonce before `estimateGas` | Estimate first, increment only on successful send (viem #3142 fixed en 2.49 pero mantener patrón) |
| Submitting N+1 while N is stuck | Unblock N first via speed-up or cancel |
| Retrying a reverted transaction | Reverts are logic errors — log, discard, alert |
| Gas bump < 10% on RBF | Minimum 10% required by EIP-1559 |
| Not persisting `inFlight` to Redis | Crash loses pending tx data — and today nothing is persisted at all, so this is a gap to close (§ 3.5) |
| Parallel nonce without atomicity | Two sends from one EOA need an atomic allocator; `getTransactionCount` in parallel returns duplicates |
| No volume cap on createDuel | Matchmaking bug can drain operator RON in minutes — cap tx/hour, and never cap cancels/resolutions |
| Storing private key in code or logs | env var minimum; KMS recommended |
| `watchBlocks` for balance checks | A block subscription buys nothing for a number you already know changed; `setInterval` 60 s (§ 9) |
| Citing Dwellir or QuickNode as documented Ronin RPCs | La [lista oficial](https://docs.roninchain.com/developers/tools/node-providers) nombra Conduit, Alchemy, Chainstack, dRPC, Moralis, Tatum, Tenderly |
| Pausing matchmaking at WARNING | Too aggressive — WARNING has hundreds of duels of runway. Pause at EMERGENCY (§ 9.2) |
| `eth_getLogs` sin trocear por el fork | `RONIN_MAX_BLOCK_RANGE = 200` y `sweepBlocks` partiendo en el bloque del fork (§ 17.2) |
| Logging raw RPC URL | Use `redactRpcUrl()` from `redact-rpc.ts` — RPC URLs contain auth tokens |
| Logging raw private key | `OPERATOR_PRIVATE_KEY` must never appear in code or logs |
| Instalar paquetes del namespace `viem` distintos de `viem` exacto | Tres typosquats con malware activo (GHSA-88qj-pvmg-2jvm, GHSA-rhm2-cc4p-vfxq, GHSA-pm4g-83cj-7858) — un paquete `*viem*` en el lockfile es un incidente supply-chain sobre la firmante |
| Using float for RBF gas bump | Production uses BigInt-only math (`1100n/1000n`) — zero floating point |
| Instant balance tier transition | Balance monitor debounces: 2 consecutive checks commit a tier change |
| Hardcoding cancel tx gas | Native self-send (0-value, no calldata) = 21,000 gas exactly (Yellow Paper §104) |
| Bajar el pin de `effect` por debajo de 4.1.3 | From 4.1.3 the race loser is interrupted properly (#10367); below it a timed-out send can keep running and hold the serial queue (§ 6.6) |

---

## 14. Key Compromise Playbook

Compromise response, in this order: **PAUSE** (`pause()` — `DEFAULT_ADMIN_ROLE`, `whenNotPaused` blocks `createDuel`) → **REVOKE** (`revokeRole(OPERATOR_ROLE, compromised)`, which also removes `emergencyCancel`, `requestDuelSeed` and `resolveSkillDraw` from the attacker) → **ROTATE** (new EOA + `grantRole`, § 11) → **AUDIT** (24h tx review) → **RESUME** (`unpause()`) → **POST-MORTEM**.

Verified in `contracts/contracts/`:
- `pause()`/`unpause()` are `onlyRole(DEFAULT_ADMIN_ROLE)` (`CryptoDuelsVaultAdmin.sol`).
- `withdraw()` and `cancelDuel()` are **not** `whenNotPaused` — players can always exit, even with the operator compromised and the Vault paused.
- `disableOperatorDuelCreation()` is a **permanent, irreversible** switch (`onlyRole(DEFAULT_ADMIN_ROLE)`). Use it only when role revocation is not enough: it retires the operator's ability to create duels for the life of the proxy. `revokeRole` is the reversible move; do not burn the kill switch first.
- `emergencyCancel` has a floor of `emergencyTimeoutBlocks >= 75` blocks (= 150 s at ~2 s/block) to stop a compromised operator from cancelling a live duel before it can be played.

**Do not leave a compromised key funded.** Revocation removes authority; draining RON removes the attacker's gas.

Full playbook (response steps with timing, rotate procedure, audit checklist, post-mortem questions): see [`references/security-playbooks.md`](./references/security-playbooks.md) § 1

---

## 15. On-Chain Rate Limits

Backend caps (§ 10) are the first line of defense. **There are no per-block or TVL-limit parameters in the Vault today**: `maxDuelsPerBlock` and `maxTotalEscrowUSDC` do not exist in `contracts/contracts/*.sol` (they are a design proposal in `references/security-playbooks.md` § 2, not deployed code). What actually limits a compromised key on-chain:

| Layer | Mechanism (real) | Who can act |
|---|---|---|
| L1 | Backend volume cap (100 createDuel/h, fail-closed on Redis) | worker |
| L2 | `OPERATOR_ROLE` — only the operator EOA can `createDuel`/`requestDuelSeed`/`resolveSkillDraw`/`emergencyCancel` | AccessControl |
| L3 | `pause()` blocks `createDuel` (`whenNotPaused`); player `withdraw()`/`cancelDuel()` keep working | `DEFAULT_ADMIN_ROLE` |
| L4 | `revokeRole(OPERATOR_ROLE, key)` — removes every operator power at once | `DEFAULT_ADMIN_ROLE` |
| L5 | `disableOperatorDuelCreation()` — permanent, irreversible stop of operator-created duels | `DEFAULT_ADMIN_ROLE` |

A compromised operator key bypasses L1 and keeps L2's authority until you revoke it — which is why revocation is the first containment step, not `pause()`. `emergencyTimeoutBlocks` (admin-tunable in `[75, 6000]`, ≈150 s to ~3.3 h at ~2 s/block) is the guard against the key cancelling fresh duels.

If you want an on-chain rate cap, it does not exist yet: propose it in `write-adr` first. Contract pattern and tuning: see [`references/security-playbooks.md`](./references/security-playbooks.md) § 2

---

## Material de referencia

El contenido de profundidad de este documento vive en [`references/16-reference-map.md`](references/16-reference-map.md): 16. Reference Map, 17. Ronin L2 (OP Stack) — Estado Post-Hardfork.
