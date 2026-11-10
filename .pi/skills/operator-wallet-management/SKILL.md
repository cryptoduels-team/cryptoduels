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
> - `references/nonce-queue.md` — Redis-backed queue internals: `syncNonceFromChain`, `reserveNonce`, in-flight tracker, RBF, batching
> - `references/balance-monitoring.md` — threshold evaluator, webhook alerts, VRF runway calc, volume cap implementation
> - `references/security-playbooks.md` — key compromise response sequence, on-chain rate limit contract patterns, defense-in-depth
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> **Refresh 2026-11-10 (deep)** — viem latest es **2.57.17** (2026-11-03); el repo resuelve `2.56.7`. Cuatro releases tocan directamente la nonce queue y el RBF del operator: `2.57.10` añade el parámetro `replacement` a `waitForTransactionReceipt` (detecta txs reemplazadas por RBF que el nodo descartó antes de que el wait leyera el resultado) y corrige que `onReplaced` no se invocara con `confirmations > 1` (#5284) ([release](https://github.com/wevm/viem/releases/tag/viem@2.57.10)); `2.57.15` añade `nonce` opcional a `NonceManager.reset` y hace que `sendTransaction`/`sendTransactionSync` propaguen el nonce consumido cuando el envío falla tras `consume` (#5373) ([release](https://github.com/wevm/viem/releases/tag/viem@2.57.15)); `sendTransactionSync`/`writeContractSync` dejan de filtrar nonce cuando el nodo acepta la tx pero falla antes del receipt (#5377); `2.57.16` corrige el duplicado de nonce cuando el nonce consumido era `0` (#5244). **Acción**: subir el piso del operator a `>=2.57.15` —con `2.56.7` el path sync puede filtrar nonce y la recuperación de gap no puede reposicionar el manager. Sin cambios de API en `createNonceManager({ source: jsonRpc() })`.
>
> Verificado: 2026-11-10. viem 2.56.9 is the last of the 2.56.x line (2026-09-24); npm dist-tag latest is 2.57.17 (2026-11-03); this repo resolves 2.56.7 via pnpm-lock.yaml. https://github.com/wevm/viem/releases/tag/viem%402.56.9. `createNonceManager({ source: jsonRpc() })` API estable; `nonceManager` default exportado desde `viem/accounts`. `prepareTransactionRequest` admite `nonceManager` explícito (preferible cuando se mezclan firmas paralelas y secuenciales). Nuevo en 2.55: OP Stack transaction receipts incluyen `depositNonce` y `depositReceiptVersion` — relevante para parsear receipts de transacciones L2. ioredis v5.11.1 ESM named import. CryptoDuels operator wallet implementation: `apps/worker/src/operator/` — 5 production modules (NonceQueue, EffectOperatorResilience, VolumeCap, BalanceMonitor, NoncePersist) + 2 support modules (RBF gas bumping, RPC URL redaction). Fuente: `apps/worker/src/operator/` (16 .ts files, 2 test suites each).

> **viem 2.57.0 — 2.57.3 changelog (2026-10-01 — 2026-10-04):**
> - **2.57.0** (2026-10-01) — **`waitForTransactionReceipt` concurrent calls fix (#5142, CRÍTICO para operator)** — calls concurrentes al mismo hash ahora heredan options de la primera llamada (previo a este fix, una llamada tardía con `timeout: 60000` podía ser cancelada prematuramente por la primera llamada con `timeout: 3000`). **IMPACTO DIRECTO**: el flujo RBF del operator wallet hace llamadas concurrentes a `waitForTransactionReceipt` para tracking de tx; este fix asegura que cada llamada maneja sus propias opciones correctamente. https://github.com/wevm/viem/pull/5142
> - **2.57.2** (2026-10-01) — Chain and token additions only — **NULO** para CryptoDuels. https://github.com/wevm/viem/releases/tag/viem%402.57.2
> - **2.57.3** (2026-10-04) — Fix de `sendCalls` con `experimental_fallback` (Base RPC, NULO para worker) — NULO. Fix de `getContractError` cuando el error `cause` no es un objeto — **BAJO**: robustez del decode de errores en paths de tx del operator wallet, previene crashes en logs de tx fallidas. https://github.com/wevm/viem/releases/tag/viem%402.57.3
> - **Conclusión 2.57.0–2.57.3: #5142 (concurrent WTHR) es el fix más relevante para operator-wallet (RBF flow). Sin breaking changes.**

> **viem 2.57.x — Entry Points deprecation (2.57.x):**
> - Entry Points `viem/public`, `viem/contract` deprecated — migrar a import from `'viem'` antes de v3. **IMPACTO**: si el operator usa `import { createPublicClient } from 'viem/public'` o `import { simulateContract } from 'viem/contract'`, migrar a `import { createPublicClient, simulateContract } from 'viem'`. Las imports directas desde `viem/` son la única vía soportada en v3. No es breaking yet, pero los warnings se activan. Revisar `apps/worker/src/operator/**/*.ts` y migrar imports de Entry Points. Ver [viem migration guide](https://github.com/wevm/viem/blob/main/site/pages/docs/migration-guide.mdx).

> **viem 2.57.4 — 2.57.7 (auditado 2026-10-20):**
> - **2.57.4** (2026-10-08) — `ox` 0.14.54 (depen. interna, NULO), Tempo key-authorization (#5204, NULO — CryptoDuels NO usa Tempo); ZoneInbox ABI (#5190, NULO). https://github.com/wevm/viem/releases/tag/viem%402.57.4
> - **2.57.5** (2026-10-12) — QMS Testnet chain add (#5193, NULO); Arc Testnet URLs (#5202, NULO); `waitForCallsStatus` concurrent waits (#5196, NULO — no usamos JP); http transport timeout ahora aplica durante lectura del body y con `abortSignal` (#5200, **RELEVANTE** para resiliencia RPC del operator — mejora la recuperación ante timeouts en RPCs lentos); viem/tempo (#5220/#5214, NULO); `normalizeSignature` con espacio tras paréntesis (#5201, menor); **`waitForTransactionReceipt` detecta correctamente tx de reemplazo cuando el RPC devuelve addresses en distinto case (#5192, DIRECTAMENTE ÚTIL** para el flujo RBF/stuck-tx del operator wallet en Ronin). https://github.com/wevm/viem/releases/tag/viem%402.57.5
> - **2.57.6** (2026-10-15) — WebSocket/IPC subscription leak fix (#5213, **RELEVANTE** para operator — previene leaks de suscripciones WS a Ronin RPC cuando se usa `watchContractEvent` o suscripciones persistentes; sin este fix, cada ciclo reconnect++ de `watchContractEvent` acumula suscripciones huérfagas que eventualmente agotan el quota WS de Ronin). https://github.com/wevm/viem/releases/tag/viem%402.57.6
> - **2.57.7** (2026-10-17) — `prepareTransactionRequest` preserves relay-filled validBefore/validAfter for sponsored Tempo transactions (#5232, NULO — CryptoDuels NO usa Tempo). https://github.com/wevm/viem/releases/tag/viem%402.57.7
> - **Conclusión: sin breaking changes. #5192 (RBF reemplazo case) y #5213 (WS/IPC leak) son los fixes más relevantes para operator-wallet. El resto es NULO o mejora menor.**

> **viem 2.57.9 — 2.57.17 (auditado 2026-11-10):**
> - **2.57.9** (2026-10-30) — `fallback` transport ya no descarta el `signal` de la petición; las peticiones abortadas no quedan pendientes en transports que ignoran el signal (#5258). **RELEVANTE para operator**: el flujo de retry con `Effect.timeout` sobre `sendTransaction` no deja huerfanatas las peticiones abortadas al RPC, evitando leaks de conexiones y timeouts inesperados en RBF/cancel. https://github.com/wevm/viem/pull/5258
> - **2.57.11** (2026-11-01) — `getTransactionConfirmations` ya no devuelve 0 o negativo cuando el bloque leído es anterior al bloque de la tx (#5275). **RELEVANTE para operator**: la detección de txs stuck (que compara blockNumber de la tx con el bloque actual) ahora devuelve valores positivos correctos, evitando falsos positivos de "tx confirmada" cuando la lectura va rezagada. https://github.com/wevm/viem/pull/5275
> - **2.57.17** (2026-11-03) — el transport `http` ya no descarta `fetchOptions.headers` pasados como instancia `Headers` o arrays de tuplas ([#5404](https://github.com/wevm/viem/pull/5404)); los batch HTTP ya no heredan headers de auth de otro transport ([#5389](https://github.com/wevm/viem/pull/5389)). **IMPACTO BAJO**: solo si el operator client se crea con headers custom (ej: provider con auth tokens en headers). Sin cambios de API.
> - **Conclusión: sin breaking changes. #5258 (signal/fallback) y #5275 (confirmations) son relevantes para operator. #5404/#5389 solo afectan si se usan headers custom.**

> **viem 2.56.0 — 2.56.3 changelog (2026-08-26 — 2026-09-02):**
> - **Tempo breaking changes (NULO para CryptoDuels)** — 2.56.0 reorganizó imports de Tempo: `Abis.abis` → `Abis.all`, exports `viem/tempo/zones` → `viem/tempo`, Zone curried → `Zone.a/b/from()`, `Addresses.zonePortal(id)` (#5040, PR https://github.com/wevm/viem/pull/5040). **IMPACTO: NINGUNO** — CryptoDuels usa USDC ERC-20 en Ronin L2, NO Tempo.
> - **hexToBigInt/hexToNumber parity fix (2.56.2)** — corrigió crash con hex strings de longitud impar (#4913). **IMPACTO BAJO**: relevante solo si el operator wallet procesa hashes raw de mempool con longitud no estándar. **Fuente: github.com/wevm/viem/releases/tag/viem%402.56.2**
> - **isHash false positive fix (2.56.2)** — `isHash` ya no retorna `true` para hex de 63 chars (#5042). **IMPACTO BAJO**: previene validación incorrecta de tx hashes en logs del operator. **Fuente: github.com/wevm/viem/releases/tag/viem%402.56.2**
> - Sin deprecaciones nuevas para APIs no-Tempo (sendTransaction, nonceManager, waitForTransactionReceipt, estimateFeesPerGas — intactas). Las best practices existentes (Math.round gas multiplier, withRetry callback safety, getOperatorFee, expiring nonces fix) siguen vigentes.

> **viem 2.56.4 — 2.56.9 changelog (2026-09-03 — 2026-09-24):**
> - **2.56.4** — Chain additions (Manta, Taiko, etc.) — **NULO** para CryptoDuels. https://github.com/wevm/viem/releases/tag/viem%402.56.4
> - **2.56.5** — Chain additions (Linea) — **NULO** para CryptoDuels. https://github.com/wevm/viem/releases/tag/viem%402.56.5
> - **2.56.6** — `estimateGas` `stateOverride` fix for Linea chains — **BAJO**: no afecta a Ronin, pero buena práctica. https://github.com/wevm/viem/releases/tag/viem%402.56.6
> - **2.56.7** — Chain additions — **NULO** para CryptoDuels. https://github.com/wevm/viem/releases/tag/viem%402.56.7
> - **2.56.8** — Fixed declaration inference for exported Tempo chains — **NULO** para CryptoDuels (NO usamos Tempo). https://github.com/wevm/viem/releases/tag/viem%402.56.8
> - **2.56.9** — `getStorageValues` action: batch retrieval de múltiples storage slots de un contract en una sola llamada RPC (#5060). **IMPACTO BAJO-ALTO**: si el operator wallet monitorea storage del Vault (ej: verificar `duelsPending` o `totalEscrow` on-chain para balance checks), esta acción reemplaza múltiples `getStorage` calls en una sola transacción. `maxUsedGas` opcional en simulateBlocks results — útil para pre-calcular gas before send en operator tx. https://github.com/wevm/viem/releases/tag/viem%402.56.9
> - **Conclusión: 2.56.4 → 2.56.9 son todos patch releases, sin breaking changes. `getStorageValues` es la única feature nueva con impacto medible para operator-wallet-management.**

> **viem 2.55.14 — 2.55.19 changelog (2026-08-19):**
> - **SIWE RFC 3339 (BREAKING)** — `verifySiweMessage` ahora exige strings RFC 3339 para `expirationTime`/`notBefore` (#4990). CryptoDuels construye SIWE messages manualmente en el worker — si usa formato no RFC-3339 (ej: "MM/DD/YYYY HH:mm:ss"), la verificacion fallará con error `SIWE_EXPIRED_INVALID`. **Fix**: usar `new Date().toISOString()` para generar nonces y timestamps SIWE. **Fuente: github.com/wevm/viem/pull/4990**
> - **Operator Fee estimation post-Isthmus (BREAKING)** — Gas Price Oracle cambió tras Isthmus upgrade de Ronin L2. viem 2.55.17 añadió `op: { getOperatorFee() }` para estimar fees del operator wallet en L2 OP Stack (#4290). **IMPACTO DIRECTO: la estimación de gas del operator puede necesitar params adicionales `op.feesPerGas`.** Revisar § 4 y comparar contra la API actual de Ronin L2 gas oracle. **Fuente: github.com/wevm/viem/pull/4290**
> - **simulateCalls asset discovery (mejora de robustez)** — detecta tokens que revert en `staticcall` post-simulación (#4997). **IMPACTO: si CryptoDuels usa simulateCalls para pre-validar USDC approval antes de deposit, la robustez mejora automaticamente.**
> - **Tempo Earn renaming (NULO)** — `recoveryRecipient` → `tempoRefundRecipient`; impacto NULO — CryptoDuels no usa Tempo (#5016).
>
> **Nuevas en 2.55.1** (2026-07-12): `blockHash` + `requireCanonical` params en `verifySiweMessage`, `verifyMessage`, `verifyHash`, `verifyTypedData` — permiten pinning de verificacion de firma on-chain a un bloque especifico via EIP-1898 (§ 3.1). Tempo zone encryption-key actions y deposit-status waiting actions (#4828).
>
> **Nuevas en 2.55.2** (2026-07-14): Tempo Zone helpers para preparar recipientes deposit encriptados con detalles normalizados, fees maximos, y gas limits distintos para callback y Zone (#4813). No afecta operator-coinflip/dice directamente — solo si CryptoDuels usa Tempo encrypted deposits para pagos.
>
> **Nuevas en 2.55.4** (2026-07-19): `getRawTransaction` action — recupera tx serializada via `eth_getRawTransactionByHash` — relevante para operator wallet si se necesita recuperar tx del mempool para RBF/cancel. Defaulted omitted `validAfter` values to random past timestamps for Tempo expiring-nonce transactions — previene nonce hash collisions (#4858, no afecta a CryptoDuels que no usa Tempo expiring-nonces). https://github.com/wevm/viem/releases
>
> **Nuevas en 2.55.5** (2026-07-21): `prepareTransactionRequest` ahora fetches Tempo fee payer signatures cuando caller omite `fees`/`gas` (#4868, #4866) — relevante si se usan Tempo transactions; garantiza que las signatures de fee payer se resuelven automaticamente. Tambien: batched concurrent `multicall` actions (#4865), updated multisig impl (#4863).
>
> **Nuevas en 2.55.11** (2026-07-29): `withRetry` fix: ya no se cuelga cuando `shouldRetry` o el callback de delay de retry lanzan una excepción (#4949). **IMPACTO DIRECTO: la retry logic del operator wallet (backoff, speed-up, cancel) ahora es robusta contra errores en callbacks.** Antes, un throw en `shouldRetry` podia colgar la promesa indefinidamente — el nonce se consumia sin ejecutarse, rompiendo la cola. Ver § 5 y § 7. `validateTypedData` ahora rechaza `int`/`uint` aliases — usar tipos canonicos EIP-712 como `uint256` (#4961). **BAJO: solo si se usan EIP-712 signatures en el operator flow.**
>
> **Nuevas en 2.55.13** (2026-08-10):
> - **ALTO** Expiring nonces ya no consumen slots secuenciales (#4967). **IMPACTO: si CryptoDuels pasa a usar Tempo expiring-nonces, el nonce queue design cambia — los nonces expirados ya no generan gaps.** Ver § 3.
> - Zone withdrawal sender tags now include fallback nonce (#4980). **BAJO: solo si se usa Tempo encrypted deposits/withdrawals.**
>
> **Nuevas en 2.55.10** (2026-07-27):
> - **CRITICO** `estimateFeesPerGas` y `fillTransaction` corrigen rounding: usaban `Math.ceil` (sobrepasaba el factor — `1.09` → `1.10`) y ahora usan `Math.round` (#4862). **IMPACTO DIRECTO: operator wallet overpagaba gas marginalmente.** Ver § 4.
> - Added `Addresses.validatorV2` for Tempo Validator Config V2 precompile (#4873) — no aplica a CryptoDuels.
> - Fixed `formatUserOperationRequest` EIP-7702 `yParity` encoding (#4900) — no aplica (UserOperations).
> - Fixed `{"type":"module"}` marker in `_types/` for TypeScript `nodenext` (#4903) — build artifact fix.
>
> **Nuevas en 2.55.19** (2026-08-19): Patch-only. Morph Tachyon mainnet/testnet chains (#5018, **NULO** — CryptoDuels no usa Morph), multisig implementation update (#5022, **NULO** — CryptoDuels no usa multisig, operador es EOA), YNX Testnet chain (#5017, **NULO**). Sin breaking changes ni features relevantes para operator-wallet-management. **Fuente: github.com/wevm/viem/releases/tag/viem%402.55.19**

> **Ronin L2 hardfork completado — 12 mayo 2026** (block 55,577,490, ~10h downtime). Post-L2 OP-Stack confirmado: bloques 100-200ms (vs 3s pre-L2), inflación RON <1% anual, base fee treasury-bound (NO burn). `pollingInterval` reducido a 250ms. `maxPriorityFeePerGas` floor 20 gwei se **mantiene** post-L2. Skynet RPC **sunset** — usar Alchemy/Chainstack/Dwellir/QuickNode. Ver Sección 17.

# Operator Wallet Management

## 1. Operator Architecture

Pipeline: **Matchmaking Queue → Nonce Queue (Redis INCR, atomic) → Gas Estimator (Ronin Gas API + 20 gwei floor) → `walletClient.sendTransaction` → In-Flight Tracker (`Map<nonce, {hash, submittedAt, data}>`) + Receipt Poller (pollingInterval matches block time, see § 17 for L2) → on success: state update; on `onReplaced`/timeout: Retry Manager (backoff, speed-up, cancel)**.

The operator is the only EOA that calls `createDuel()` on the Vault. It pays VRF `msg.value` from its RON balance. Players never sign individual duel transactions.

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

**Nota viem ≥ 2.55.5:** `prepareTransactionRequest` ahora fetches automáticamente las firmas de fee payer de Tempo cuando el caller omite `fees`/`gas` (#4868, #4866). Si CryptoDuels pasa a usar Tempo transactions con fee payers, este fix asegura que las signatures se resuelven sin requerirlas manualmente. También: `estimateFeesPerGas` usa `Math.round` para base fee multiplier desde 2.55.10 (#4862) — mayor precision en gas estimation.

**RPC Providers (post-Skynet sunset):** Skynet RPC fue discontinuado con el hardfork L2. Usar: Alchemy, Chainstack, Dwellir, o QuickNode. Evitar el RPC público de Ronin para producción (rate-limited). Configurar `RONIN_RPC_URL` con proveedor third-party.

Full setup with testnet config: see [`references/operator-examples.md`](./references/operator-examples.md) § operator-setup.ts

---

## 2.5. Production Architecture (CryptoDuels Implementation)

The operator wallet is implemented as five production modules in `apps/worker/src/operator/`:

| Module | Role | Key API |
|--------|------|---------|
| `nonce-queue.ts` | Sequential nonce queue with Effect-based retry | `NonceQueue.sync()`, `.enqueue()`, `.drain()`, `.recoverStuckTransactions()` |
| `effect-operator-resilience.ts` | Typed errors + retry schedule + pre-send simulation | `sendOperatorTransaction()`, `simulatePreSend()`, `buildOperatorRetrySchedule()` |
| `volume-cap.ts` | Redis atomic counter with TTL (Lua script) | `VolumeCap.checkAndIncrement()` |
| `balance-monitor.ts` | 4-tier RON balance with debounce | `OperatorBalanceMonitor.start()`/`.stop()`, `.evaluateTier()` |
| `nonce-persist.ts` | Redis inflight persistence (BigInt→string) | `persistInflight()`, `recoverInflight()`, `clearInflight()` |
| `rbf.ts` | BigInt RBF gas bumping | `bumpGas()`, `enforceGasCaps()` |
| `redact-rpc.ts` | RPC URL redaction for logs | `redactRpcUrl()` |

**Data flow:**
```
Matchmaking event → VolumeCap.check() → NonceQueue.enqueue()
  → estimateGas → walletClient.sendTransaction → Effect.retry
  → NoncePersist.persist(nonce) → currentNonce++
  → waitForTransactionReceipt → NoncePersist.clear(nonce)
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
| viem `nonceManager` | Single-process, `Promise.all` sends | Built-in, no infra | In-process only, lost on crash |
| Redis `INCR` | Multi-restart / production | Atomic, crash-safe | Needs sync on startup |
| Both combined | Production (recommended) | Burst concurrency + crash safety | Slightly more setup |
| Single-worker-per-EOA | Minimum viable | Simplest correctness | Throughput limit |

**Key rules:**
- On startup: always fetch `getTransactionCount(address, "pending")` and set Redis counter to match.
- `reserveNonce()` called **after** `estimateGas` succeeds — a failed estimate must NOT consume a nonce slot.
- Max in-flight: keep ≤ 16 unconfirmed txs (Ronin mempool limit behavior).
- Never submit nonce N+1 while N is stuck. Fix N first (speed-up or cancel).

```typescript
// Startup sync — always run before accepting requests
const chainNonce = await publicClient.getTransactionCount({ address: operator, blockTag: 'pending' });
await redis.set('operator:nonce', chainNonce);
```

**Production pattern**: CryptoDuels uses a **single sequential NonceQueue** (not burst). `NonceQueue` class: single worker FIFO, one tx at a time. No parallel sends.

> **viem ≥ 2.55.13 — ALTO**: Expiring nonces ya no consumen slots secuenciales (#4967). Si CryptoDuels implementa Tempo expiring-nonces en el futuro, esto cambia el nonce queue design: nonces expirados ya no generan gaps que requieran cancel tx. El patrón actual (submit cancel cuando nonce missing) sigue siendo defensivo para nonces regulares.

> **Gotcha viem #3142**: versiones anteriores a 2.49 consumían un slot de nonce aunque `estimateGas` fallara. En 2.49 este bug está corregido, pero el patrón defensivo de "reservar nonce DESPUÉS de estimateGas" debe mantenerse — es correcto por diseño, no solo como workaround.

Full Redis-backed queue: see [`references/nonce-queue.md`](./references/nonce-queue.md)

---

## 3.5. In-Flight Persistence (NoncePersist)

In-flight transactions are persisted to Redis for crash recovery (`nonce-persist.ts`):

```
Key: operator:inflight:{nonce}
Value: { hash, to, data, maxFeePerGas, maxPriorityFeePerGas, submittedAt }
TTL: 3600s (1 hour)
```

**BigInt serialization**: `maxFeePerGas` and `maxPriorityFeePerGas` are stored as JSON strings (AGENTS.md rule). Deserialized back to BigInt on recovery via `SCAN operator:inflight:*` (ioredis v6 returns `[string, string[]]`).

**Persist timing**: After successful broadcast but BEFORE incrementing nonce. On crash, recovery re-submits cancel txs for any nonce between `chainNonce` and last persisted that wasn't confirmed.

---

## 4. EIP-1559 Gas on Ronin

| Parameter | Value | Notes |
|---|---|---|
| `baseFee` floor | 1 gwei (dinámico) | Promedio 20 bloques; bufferizado ×2 por la API |
| `maxPriorityFeePerGas` floor | **20 gwei** | HARD — confirmado post-L2; por debajo = tx dropped |
| `maxFeePerGas` minimum | baseFee×2 + 20 gwei | Típicamente 22–26 gwei en práctica post-L2 |
| Gas Suggestion API | `GET /gas/suggestion` | Returns medium/high tiers (NOT slow/standard/fast post-L2) |
| Block time | **100-200ms** (post-L2) | `pollingInterval: 250` para `waitForTransactionReceipt` |
| `estimateGas` buffer | ×1.2 | Add 20% safety margin on limit |

**Gas Suggestion API (post-L2):**
```
GET https://api.roninchain.com/gas/suggestion
Response: { chain_name, type: "eip-1559", base_fee_per_gas, medium: { max_priority_fee_per_gas, max_fee_per_gas }, high: {...} }
```
Post-L2: la respuesta ya no usa `slow/standard/fast` — usar `medium` como tier estándar, `high` para urgencia. `base_fee_per_gas` ya viene bufferizado ×2 desde la API.

```typescript
const GAS_FLOOR = parseGwei('20'); // Ronin hard floor — confirmado post-L2

async function getGasParams() {
  const suggestion = await fetch('https://api.roninchain.com/gas/suggestion').then(r => r.json());
  const apiPriority = BigInt(suggestion.medium.max_priority_fee_per_gas);
  const maxPriorityFeePerGas = apiPriority > GAS_FLOOR ? apiPriority : GAS_FLOOR;
  // base_fee ya viene ×2 desde la API; calcular maxFeePerGas sobre él
  const baseFeeBuffered = BigInt(suggestion.base_fee_per_gas);
  const maxFeePerGas = baseFeeBuffered + maxPriorityFeePerGas;
  return { maxPriorityFeePerGas, maxFeePerGas };
}

// Alternativa: delegar a viem (recomendado para simplicidad)
// const fees = await publicClient.estimateFeesPerGas();
// fees.maxFeePerGas y fees.maxPriorityFeePerGas ya aplicados con chain.fees
```

**Gas precision note (viem ≥ 2.55.10):** `estimateFeesPerGas` antes usaba `Math.ceil` para el base fee multiplier, provocando overestimation (ej: `1.09` → `1.10`). Desde 2.55.10, `Math.round` recupera el valor exacto — reduce gas marginalmente en ~1-2% por tx. Si se usa `baseFeeMultiplier` custom, la precision es ahora correcta. **NEVER** hardcode `gasPrice` o `gasLimit`. Usar `estimateGas()` + clamp, o `provider.getFeeData()` / `estimateFeesPerGas()`.

---

## 5. Transaction Lifecycle

```
queue item arrives
    │
    ▼
estimateGas() ──► throws? ──► log + discard (do NOT increment nonce)
    │
    ▼
assign nonce (Redis INCR)
    │
    ▼
walletClient.sendTransaction()
    │
    ▼
waitForTransactionReceipt({ timeout: 60_000, pollingInterval: 3_000 })
    │
    ├── success ──► updateDuelState(receipt)
    ├── onReplaced ──► detect speed-up vs external replacement
    └── timeout  ──► RetryManager.speedUp(hash, nonce)
```

```typescript
const receipt = await publicClient.waitForTransactionReceipt({
  hash,
  timeout: 60_000,
  pollingInterval: 250, // post-L2: bloques 100-200ms — era 3000ms pre-L2
  onReplaced: (replacement) => {
    logger.warn({ replacement }, 'tx replaced');
    // Handle: update internal hash tracking
  },
});
```

> **viem ≥ 2.55.11 — CRÍTICO**: `waitForTransactionReceipt` usa `withRetry` internamente. Si el callback `onReplaced` o cualquier interceptor lanza un error, antes de 2.55.11 la promesa se colgaba indefinidamente — el nonce se consumía sin resultar en tx confirmada o cancellada, rompiendo la nonce queue. Desde 2.55.11 (#4949), los throws en `shouldRetry` o retry delay callbacks son gestionados gracefully. **Acción en el código**: asegurar que `onReplaced` callbacks nunca lancen — usar `try/catch` + `logger.error` en vez de `throw`.

Full sender with VRF fee: see [`references/operator-examples.md`](./references/operator-examples.md) § tx-sender.ts

---

## 6. Replace-by-Fee (RBF)

**EIP-1559 minimum bump**: new `maxPriorityFeePerGas` ≥ 10% higher than replaced tx. Practical guidance (MetaMask 2026 reference): `maxFeePerGas` ≥ **30%** higher absorbs base-fee swings during congestion — esp. relevant on Ronin post-L2 (sub-second blocks = base fee adjusts faster).

**Gas bump strategies:**

| Strategy | maxPriorityFeePerGas | maxFeePerGas | Use Case |
|---|---|---|---|
| Percentage (minimum) | `old × 1.1` | `old × 1.1` | EIP-1559 hard floor |
| Recommended (production) | `old × 1.1` | `old × 1.3` | Resists base fee spikes |
| Time-based escalation | 1.1 @ 60s, 1.3 @ 120s, 1.5 @ 300s | mirror priority factor | Automated tiers |
| Hard cap | `min(bumped, 100 gwei)` | `min(bumped, 200 gwei)` | Prevent overpay |

```typescript
const MAX_GAS_CAP = parseGwei('100'); // never overpay
function bumpGas(old: { maxFeePerGas: bigint; maxPriorityFeePerGas: bigint }, factor = 1.1) {
  const bump = (v: bigint) => {
    const bumped = (v * BigInt(Math.ceil(factor * 1000))) / 1000n;
    return bumped > MAX_GAS_CAP ? MAX_GAS_CAP : bumped;
  };
  return { maxPriorityFeePerGas: bump(old.maxPriorityFeePerGas), maxFeePerGas: bump(old.maxFeePerGas) };
}
```

**Speed-up** (same nonce, bumped fees): resubmit same `data`, `to`, `value` with new gas.
**Cancel** (self-send, same nonce, 0 value, **fixed gas**):
```typescript
// Native transfer to self: exactly 21,000 gas (Ethereum Yellow Paper §104)
// No calldata → no estimateGas needed
const CANCEL_TX_GAS = 21_000n;
await walletClient.sendTransaction({
  to: account.address, value: 0n, nonce: stuckNonce, gas: CANCEL_TX_GAS, ...bumpedGasParams,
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
| `OperatorTimeoutError` | Effect timeout exceeded (15s default) |

**Retry schedule** (used by sync, volume cap, balance monitor, tx send):
- Default: 3 total attempts (initial + 2 retries)
- Backoff: `min(base * 2^attempt, maxDelay) * jitter(0.5..1.0)`
- Base delay: 500ms, max delay: 10,000ms

**Gas clamping** (`enforceOperatorGasCaps`):
- Enforces 20 gwei floor on `maxPriorityFeePerGas` after caps are applied
- Caps: 100 gwei priority, 200 gwei total

**Pre-send simulation** (`simulatePreSend`):
- Runs `simulateContract` before `sendTransaction`
- Catches reverts early (saves gas) and classifies as `OperatorSimulationError` with extracted revert data

**Revert data extraction** (`extractRevertData`):
- Walks viem error cause chain (bounded to 5 depth)
- Falls back to `Error(string)` selector `0x08c379a0` when RPC omits revert data

All operator sends follow this pattern:
```typescript
sendOperatorTransaction(
  Effect.tryPromise({ try: () => walletClient.sendTransaction({...}) }),
  'createDuel',
)
// → retries on transient errors (3 attempts)
// → classifies: deterministic revert, timeout, or transient
```

---

## 7. Error Classification

| Error / Code | Action | Retry? |
|---|---|---|
| `nonce too low` | Reset nonce from chain | Yes (with new nonce) |
| `replacement transaction underpriced` | Bump fees ≥ 10% | Yes |
| `transaction reverted` | Log + discard | **NO** |
| `insufficient funds` | Alert + pause queue | NO — wait for top-up |
| `gas too low` | Re-estimate + bump × 1.5 | Yes |
| Receipt timeout | Speed-up (same nonce, +10% fees) | Yes |
| RPC 429 | Backoff + retry | Yes |

**Backoff formula:** `min(1000ms × 2^attempt + rand(0, 500ms), 30_000ms)`

---

## 8. Stuck Transaction Recovery

**Detection algorithm:**
1. On startup: `chainNonce = getTransactionCount(address, "pending")`
2. Compare with last known submitted nonce from Redis
3. If `chainNonce < localNonce` → transactions are stuck in mempool
4. Fetch pending txs from mempool; identify which nonces are missing

**Gap fill procedure:**
```
for nonce in [chainNonce .. localNonce - 1]:
    if nonce not in mempool:
        submit cancel tx (0-value self-send, same nonce, high gas)
    elif tx.maxFeePerGas < currentBaseFee + 20gwei:
        submit speed-up tx (same nonce, bumped gas)

Automatic modes:
  TX stuck > 60s  → speed-up (10% gas bump)
  TX stuck > 120s → cancel  (20% gas bump)
  Manual recovery → POST /admin/recover-nonce
```

**Sequential processing**: Fix nonce N before touching N+1 — never submit N+1 hoping N unblocks.

Full recovery playbook: see [`references/nonce-queue.md`](./references/nonce-queue.md) § recovery

---

## 9. RON Balance Monitoring & Alerts

Operator needs RON for `createDuel` gas + VRF `msg.value`. Running out halts duel creation. **Polling**: `setInterval` 60s — NEVER `watchBlocks` (Ronin WS subs cap 100/day).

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

**Polling**: `setInterval` 60,000ms. NOT `watchBlocks` (wastes Ronin WS subscription quota). First check fires immediately, subsequent checks every 60s. Timer is `.unref()`'d.

### 9.2 Auto-Pause on EMERGENCY

At < 0.1 RON: set `matchmakingPaused = true`; new `JOIN_QUEUE` returns `SERVICE_TEMPORARILY_UNAVAILABLE`; in-progress duels continue (nonce already reserved); auto-resume when above WARNING (5 RON). Why not pause at CRITICAL? < 1 RON still buys ~40-200 txs (gas ~0.005-0.025); EMERGENCY = ~4-20 txs left.

### 9.3 VRF Reserve + Invariant

- VRF reserve: `reserveNeeded = VRF_FEE × (SCARD('duels:pending_vrf') + 10)`; baseline ~0.01 RON/req. Alert if `vaultBalance < reserveNeeded`.
- USDC invariant: `balanceOf(vault) == sum(balances) + sum(escrows)` — any mismatch → pause + full audit (NOT just an alert).

### 9.4 Dashboard Gauges

`operator.ron_balance`, `vault.ron_balance`, `operator.tx_per_hour`, `operator.projected_runway_hours` (= balance / (avg_gas × tx_per_hour)), `operator.alert_tier` (0–3), `operator.matchmaking_paused` (0/1).

Full implementation (thresholds eval, webhookAlert, VRF runway calc, error tracking integration): see [`references/balance-monitoring.md`](./references/balance-monitoring.md)

---

## 10. Volume Caps

Volume caps prevent runaway operator spending if a bug causes tx spam. Without caps, a matchmaking loop bug could drain the wallet in minutes.

### 10.1 Configuration

| Parameter | Default | Description |
|---|---|---|
| `MAX_CREATE_DUEL_PER_HOUR` | 100 | Max `createDuel` txs per rolling hour |
| `VOLUME_CAP_WARNING_PCT` | 80 | Alert when this % of cap reached |

### 10.2 Redis Counter with Lua Script (Atomic)

Production uses a **single Lua script** (not separate INCR+EXPIRE) for atomicity:

```lua
local c = redis.call('INCR', KEYS[1])
if c == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return c
```

- Key: `cryptoduels:operator:createDuel:count`
- TTL: 3600s (1 hour), applied atomically only on first increment (`count === 1`)
- **Fail-closed (ADR 0008)**: Redis failure → return `DEGRADED`, reject createDuel. Consistency over availability when funds are at risk.
- **Hard cap**: `count > 100` → reject tx with `CAP_EXCEEDED`
- **Warning**: at 80% of cap → return with `WARNING` reason, continue allowing
- Atomic: Lua ensures no race between INCR and EXPIRE in multi-instance deployments.

### 10.3 Integration with Transaction Lifecycle

Insert **before** `estimateGas` in the tx lifecycle (Section 5):

```
queue item → checkAndIncrementVolumeCap() → estimateGas() → assign nonce → send
                     │
                     └── false → reject + requeue with delay
```

If `estimateGas` fails after counter increment, count is slightly inflated. Acceptable — safety mechanism, not billing. TTL resets hourly.

### 10.4 Environment Variables

```bash
MAX_CREATE_DUEL_PER_HOUR=100
ALERT_WEBHOOK_URL=https://events.pagerduty.com/v2/enqueue
PAGERDUTY_ROUTING_KEY=<sealed>
```

Full implementation (checkAndIncrementVolumeCap, webhookAlert): see [`references/balance-monitoring.md`](./references/balance-monitoring.md)

---

## 11. Key Storage & Rotation

**Storage tiers:**

| Tier | Method | Use | Risk |
|---|---|---|---|
| Dev | `OPERATOR_PRIVATE_KEY` env var | Local only | Plain text in env |
| Prod minimum | Railway sealed variable | CI/CD | Accessible via Railway API |
| Recommended | AWS KMS + `@aws-sdk/client-kms` | Production | Key never leaves KMS |
| Maximum | HSM (Hardware Security Module) | High-value | Cost + complexity |

**Key rotation via `setOperator()`** (zero-downtime):

```
1. Fund new operator address with RON (gas) and verify
2. Call vault.setOperator(newOperator) — owner-only
3. Update Railway / KMS to new key
4. Redeploy worker with new key active
5. Confirm new worker is processing transactions
6. Drain old operator: send remaining RON to treasury
7. Revoke old key from secrets store
```

Critical: new operator must be set on-chain **before** old process stops. Overlap by ≥ 1 block confirmation.

Full rotation script: see [`references/operator-examples.md`](./references/operator-examples.md) § key-rotation.ts

---

## 12. Hotspot Mitigation

| Hotspot | Mitigation | At Scale |
|---|---|---|
| **Vault contract** | Batch + async processing | Not shardable (single source of truth) |
| **Operator wallet** | Nonce queue with Redis INCR (§3) | Multiple operator wallets with round-robin |
| **Popular tier queue** | Redis sorted set + `ZPOPMIN` | Partition per tier — already isolated |

**Pattern**: Identify → Queue/Batch → Shard (if domain allows) → Monitor. Anti-pattern: adding workers without fixing the shared resource.

---

## 13. Anti-Patterns

| Anti-Pattern | Correct Approach |
|---|---|
| Hardcoding `gasPrice` or `gasLimit` | Always `estimateGas()` + clamp to floor; usar `estimateFeesPerGas()` |
| `maxPriorityFeePerGas < 20 gwei` | Hard floor 20 gwei — confirmado post-L2; usar `defaultPriorityFee` en chain config |
| Usar tiers `slow/standard/fast` de Gas API | Post-L2 la API devuelve `medium/high` — actualizar parseo |
| `pollingInterval: 3000` post-L2 | Reducir a 250ms — bloques son 100-200ms en OP Stack |
| Incrementing nonce before `estimateGas` | Estimate first, increment only on successful send (viem #3142 fixed en 2.49 pero mantener patrón) |
| Submitting N+1 while N is stuck | Unblock N first via speed-up or cancel |
| Retrying a reverted transaction | Reverts are logic errors — log, discard, alert |
| Gas bump < 10% on RBF | Minimum 10% required by EIP-1559 |
| Not persisting `inFlight` to Redis | Crash loses pending tx data — persist on every mutation |
| Parallel nonce without atomicity | Use Redis INCR — `getTransactionCount` in parallel produces duplicates |
| No volume cap on createDuel | Matchmaking bug can drain operator RON in minutes — cap tx/hour |
| Storing private key in code or logs | env var minimum; KMS recommended |
| `watchBlocks` for balance checks | Wastes Ronin WS subscriptions — use `setInterval` |
| Usando Skynet RPC en producción | Skynet está sunset — migrar a Alchemy/Chainstack/Dwellir/QuickNode |
| Pausing matchmaking at WARNING | Too aggressive — WARNING has ~40-200 txs runway. Pause at EMERGENCY |
| `eth_getLogs` cruzando block 55,577,490 | Partir query en dos rangos: pre-fork y post-fork (§ 17.2) |
| Logging raw RPC URL | Use `redactRpcUrl()` from `redact-rpc.ts` — RPC URLs contain auth tokens |
| Logging raw private key | `OPERATOR_PRIVATE_KEY` must never appear in code or logs |
| Using float for RBF gas bump | Production uses BigInt-only math (`1100n/1000n`) — zero floating point |
| Instant balance tier transition | Balance monitor debounces: 2 consecutive checks commit a tier change |
| Hardcoding cancel tx gas | Native self-send (0-value, no calldata) = 21,000 gas exactly (Yellow Paper §104) |

---

## 14. Key Compromise Playbook

If the operator private key is leaked or suspected compromised, the response is a 5-step sequence: **PAUSE** (owner calls `pause()` on Vault) → **ROTATE** (new EOA + `setOperator(newAddress)`) → **AUDIT** (24h tx review) → **RESUME** (`unpause()` after audit) → **POST-MORTEM**. Critical: `pause()` is owner-only; `withdraw()` and `cancelDuel()` are NEVER paused (players can always exit).

Full playbook (response steps with timing, rotate procedure, audit checklist, post-mortem questions): see [`references/security-playbooks.md`](./references/security-playbooks.md) § 1

---

## 15. On-Chain Rate Limits

Backend rate limits (§ 10) are first-line defense; on-chain limits in the Vault are last resort if backend or operator key is compromised.

| Parameter | Default (pre-L2) | Default (post-L2, see § 17) | Purpose |
|-----------|------------------|------------------------------|---------|
| `maxDuelsPerBlock` | 5 | 30 (or sliding window over 5s) | Per-block cap |
| `maxTotalEscrowUSDC` | 50,000 USDC | 50,000 USDC | TVL cap |

Defense-in-depth: backend caps → operator caps (§ 10) → on-chain caps → `pause()` (owner). Each layer independent — a compromised operator key bypasses L1–L3 but NOT L4 (owner-only).

Contract pattern, sliding-window post-L2 design, tuning guidance: see [`references/security-playbooks.md`](./references/security-playbooks.md) § 2

---

## Material de referencia

El contenido de profundidad de este documento vive en [`references/16-reference-map.md`](references/16-reference-map.md): 16. Reference Map, 17. Ronin L2 (OP Stack) — Estado Post-Hardfork.
