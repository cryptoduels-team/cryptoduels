---
name: usdc-erc20-approval-flows
description: ERC-20 USDC approval patterns for CryptoDuels — exact approval (NEVER unlimited), 2-step approve+deposit flow, parseEventLogs + decodeEventLog on-chain event verification, useSimulateContract pre-validation, allowance checks, revocation, BigInt/parseUnits, Wagmi v2 + viem 2.56.x→2.57.x migration. CCIP Bridged Ronin USDC has no permit/Permit2/EIP-3009 — classic approve only. See references/approval-alternatives.md for Permit2/ERC-7674/EIP-7702/EIP-5792, front-running mitigation, roadmap.
trigger: "cuando trabajes con aprobacion USDC, deposit flow, allowance, approve+transferFrom, ERC-20 approval, parseEventLogs, decodeEventLog on-chain verification, o viem 2.57.x bump"
scope: web3
auto_invoke:
  - "implementar approve USDC"
  - "deposit flow con ERC-20 approval"
  - "manejar allowance antes de deposit"
  - "approve + deposit en 2 pasos"
  - "verificar allowance on-chain"
  - "revocar aprobacion USDC"
  - "simular approve antes de enviar"
  - "useSimulateContract ERC-20"
  - "front-running approval mitigation"
  - "batch approve + deposit"
  - "verificar evento Approval on-chain"
  - "parseEventLogs verificacion deposito"
  - "getAllowance con token symbol"
  - "bump viem 2.56.x a 2.57.x"
  - "migrar viem 2.57.0 breaking logIndex"
  - "bump viem ^2.56.7 a ^2.57.0"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  filePattern:
    - "**/deposit/**"
    - "**/approval/**"
    - "**/usdc/**"
    - "**/wallet/**/*.tsx"
    - "**/useDeposit*"
    - "**/useApproval*"
    - "**/useAllowance*"
    - "**/DepositButton*"
    - "**/DepositForm*"
  bashPattern:
    - "approve"
    - "allowance"
    - "deposit"
    - "parseUnits"
    - "erc20"
    - "transferFrom"
    - "simulateContract"
    - "useWriteContracts"
    - "temporaryApprove"
  priority: 85
---

> Verificado: 2026-11-10 (Wagmi v2.x, viem 2.57.x estable — `useSimulateContract` + `useWriteContract` canonico; `parseEventLogs` + `decodeEventLog` para verificacion on-chain; CCIP Bridged USDC en Ronin sin permit/EIP-3009; dist-tag `latest` de viem = 2.57.17, dist-tag `next` = 3.0.0-next.13, **el proyecto resuelve viem 2.56.7 por `pnpm-lock.yaml` (CI: `--frozen-lockfile`), no por el caret range** — ver §1.5 para breaking changes de 2.57.x y plan de bump; wagmi v3 latest 3.7.7, wagmi v2 latest 2.19.5 con peer `viem: 2.x`; tanto-widget npm latest 0.0.5 (GitHub latest 0.0.6, sin publicacion en npm), proyecto pin `^0.0.5`). package.json pin: `"viem": "^2.56.7"`, `"wagmi": "^2"`.
>
> **Breaking: wagmi 3.7.4 removio `Hooks.zone.useDepositStatus` → migrar a `useWaitForTransactionReceipt` (fuente: https://github.com/wevm/wagmi/releases/tag/wagmi%403.7.4). viem 2.54.0 cambio critico: ERC-20 token actions ahora resuelven simbolo desde `Client.tokens[]` array, no de chain config (fuente: https://github.com/wevm/viem/releases/tag/viem%402.54.0). viem 2.56.0 anade breaking SOLO en `viem/tempo` — no afecta approval; ver §1.3.2. viem 2.57.0 ELIMINA entrypoints modulares, cambia `logIndex`/`transactionIndex` de `bigint` a `number` — ver §1.5 detallado. El proyecto sigue en wagmi v2 — NO actualizar a v3 sin evaluar breaking changes. viem 2.57.17 (latest, 2026-11-10) no introduce ningun breaking adicional; el bump de `^2.56.7` a `^2.57.0` es seguro para CryptoDuels (§1.5.4).**

# USDC ERC-20 Approval Flows — CryptoDuels

Exact approval, 2-step deposit UX, allowance management, error handling. Wagmi v2 + viem on Ronin. Esta skill cubre el flujo de aprobación; alternativas (Permit2/ERC-7674/batch) en `references/approval-alternatives.md`.

**Complementary skills (do NOT duplicate):**
- `frontend-web3` → wallet connection, provider setup, on-chain reads
- `money-decimal-handling` → BigInt math, fee calculations, formatting rules
- `defi-security` → approval attack vectors, reentrancy, access control
- `error-handling-patterns` → viem `BaseError.walk()` typed errors
- `tanstack-query` → Wagmi v2 hooks underlying React Query coordination
- `game-result-verification` → on-chain verification after deposit completes

---

> **Lazy-load:** read `references/approval-alternatives.md` ONLY when evaluating Permit2 / EIP-2612 / ERC-7674 / EIP-7702 alternatives, designing batch flows (EIP-5792), auditing front-running, or re-evaluating after roadmap triggers (CCTP V3 on Ronin, Tanto Widget batch support).

---

## 1.1. Wagmi 3.x Breaking Changes (DO NOT UPGRADE YET)

Wagmi 3.7.4 dropped `Hooks.zone.useDepositStatus` — replaces with `useWaitForTransactionReceipt` for zone deposit tracking ([source: wagmi@3.7.4](https://github.com/wevm/wagmi/releases/tag/wagmi%403.7.4)). Since CryptoDuels uses `useDepositFlow` with imperative `publicClient.waitForTransactionReceipt` (not `useWaitForTransactionReceipt`), wagmi 3 migration path is: review all reactive `useWaitForTransactionReceipt` usages → ensure no use of `Hooks.zone.*` hooks remain.

Wagmi 3 also changes `useReadContract` return shape (consolidates `data`/`isLoading`). The `useDepositFlow` pattern of `data: currentAllowance` still works — Wagmi 3 maintains compat.

**Veredicto para CryptoDuels:** Project has `"wagmi": "^2"`. Tanto Widget v0.0.5+ still targets Wagmi v2. Do NOT migrate to wagmi 3 until tanto-widget releases a v3-compatible version. Version gate tracked via `rules.yaml` version constraint.

**Estado actual (2026-09-01):** El dist-tag `latest` de wagmi en npm es **3.7.7** (2026-08-27; patch que solo sube dependencias `@wagmi/core@3.6.5` + `@wagmi/connectors@8.2.0`; fuente: https://github.com/wevm/wagmi/releases/tag/wagmi%403.7.7). La linea **v2 mas reciente sigue siendo 2.19.5** con peer `viem: 2.x` (fuente: https://registry.npmjs.org/wagmi), asi que el gate "no migrar a v3 hasta que tanto-widget soporte v3" **sigue vigente** y el pin `wagmi: ^2` de `apps/web/package.json` es correcto. Ademas, viem publico el prerelease **`3.0.0-next.13`** (dist-tag `next`; fuente: https://registry.npmjs.org/-/package/viem/dist-tags) — un major viem v3 esta en el horizonte pero aun **no es estable**; re-evaluar `useSimulateContract`/`parseEventLogs`/Token Actions cuando viem 3 llegue a `latest`.

---

## 1.2. viem 2.54+ Breaking: `tokens` Config Requirement

viem 2.54.0 changed ERC-20 token actions to resolve tokens from `Client.tokens[]` array instead of built-in chain config ([source: viem@2.54.0](https://github.com/wevm/viem/releases/tag/viem%402.54.0) #4767). This is **relevant for `client.token.getBalance({ token: 'usdc' })` symbol resolution**, as it will fail without passing `tokens: [usdc]` to `createPublicClient`.

```typescript
import { createPublicClient, http } from "viem";
import { ronin } from "viem/chains";  // Ronin mainnet, chainId 2020
import { defineToken } from "viem/tokens";

const usdcRonin = defineToken({
  address: "0x0b7007c13325c48911f73a2dad5fa5dcbf808adc",
  decimals: 6,
  symbol: "USDC",
  name: "USD Coin",
  chainId: 2020,
});

const client = createPublicClient({
  chain: ronin,
  tokens: [usdcRonin],  // required for viem >= 2.54
  transport: http(),
});

// NOW WORKS:
const balance = await client.token.getBalance({ account, token: "usdc" });
// Returns: { amount: bigint; decimals: number; formatted: string }  (Amount object since 2.54)
```

**CryptoDuels impact:** The project's `useDepositFlow` (§2.2) uses `useReadContract` (Wagmi v2) with explicit `erc20Abi` and raw `USDC_ADDRESS` — this bypasses Token Actions entirely and is **NOT affected** by the `tokens[]` requirement. The `allowance` reads are always via `useReadContract({ address, abi, functionName: "allowance" })`, never `client.token.getAllowance()`.

However, any direct `client.token.getBalance({ account, token: "usdc" })` call (e.g. in a standalone balance query page) must either:
1. Pass `tokens: [usdc]` to the client, OR
2. Use `useReadContract`/`publicClient.read` with explicit `erc20Abi` (recommended for CryptoDuels)

**viem 2.54.0 also changed:**
- `client.token.getBalance()` / `client.token.getAllowance()` now return `Amount` objects `{ amount, decimals, formatted }` instead of `bigint` ([source: viem@2.54.0](https://github.com/wevm/viem/releases/tag/viem%402.54.0) #4767)
- `viem/tokens` new entrypoint with curated `usdc`/`usdt`/`dai` definitions ([source: viem@2.54.0](https://github.com/wevm/viem/releases/tag/viem%402.54.0) #4767)
- `defineToken()` helper for custom tokens ([source: viem@2.54.0](https://github.com/wevm/viem/releases/tag/viem%402.54.0) #4767)

**Note:** `viem/tempo` token actions also changed in 2.54.0, but Tempo is experimental and not used in production.

| viem ≥ | Feature | CryptoDuels relevance |
|--------|---------|----------------------|
| 2.57.11 | block-number cacheTime default = `min(pollingInterval, chain.blockTime / 2)` ([PR #5274](https://github.com/wevm/viem/pull/5274)) | RPC cache se ajusta automaticamente al polling interval. Para Ronin (~2s block time), el cache default ahora ~1s en vez de valores estaticos. Mejora la frescura de `allowance`/`balanceOf` reads sin configurar nada. **No cambia la API.** |
| 2.57.12 | `waitForTransactionReceipt` `replacement` detection — a dropped-then-replaced transaction is detected before the first poll; onReplaced also fires for confirmations > 1 ([PR #5284](https://github.com/wevm/viem/pull/5284)) | **Directamente relevante a approve/deposit gas bump.** Cuando un usuario hace bump de gas en approve o deposit, `waitForTransactionReceipt` detecta el reemplazo antes del primer poll y dispara `onReplaced`. **No cambia `useDepositFlow` actual** (que usa `publicClient.waitForTransactionReceipt` imperativo), pero cualquier hook que use la version reactiva con `onReplaced` se beneficia automaticamente. |

---

## 1.3. viem 2.55.x — Nuevas features relevantes

| viem ≥ | Feature | CryptoDuels relevance |
|--------|---------|----------------------|
| 2.55.0 | `depositNonce` + `depositReceiptVersion` en OP Stack transaction receipts ([PR #4817](https://github.com/wevm/viem/pull/4817)) | Util para cross-chain deposits via Ronin — verificar el nonce del deposito en receipt para deduplicacion |
| 2.55.1 | `blockHash` + `requireCanonical` en `verifySiweMessage` ([PR #4823](https://github.com/wevm/viem/pull/4823)) | Mejora SIWE verification security — no afecta approval flow directamente |
| 2.55.2 | Zone encryption-key y deposit-status waiting helpers ([PR #4828](https://github.com/wevm/viem/pull/4828)) | Tempo Zone experimental — sin impacto en approval flow actual |
| 2.55.5 | Batched concurrent multicall en aggregate call ([PR #4865](https://github.com/wevm/viem/pull/4865)) | Acelera queries multiples de balance en el futuro — no aplica a approve/deposit flow actual |
| 2.55.7 | Earn actions para Tempo ([PR #4881](https://github.com/wevm/viem/pull/4881)) | Tempo experimental — sin impacto |
| 2.55.8 | Removed `portalAddresses` de `viem/tempo` | Si se usa wagmi tempo experimental en futuro, verificar compatibilidad con viem ≥2.55.8 ([source: viem@2.55.8](https://github.com/wevm/viem/releases/tag/viem%402.55.8)) |
| 2.55.8 | Zone E metadata, added `separators` for Zone E ([PR #4891](https://github.com/wevm/viem/pull/4891)) | Tempo experimental — sin impacto |
| 2.55.10 | `Addresses.validatorV2` for Tempo Validator Config V2 ([PR #4873](https://github.com/wevm/viem/pull/4873)) | Tempo experimental — sin impacto |

| 2.55.13 | `withRetry` fix — no hang con expiring nonces, preserva nonce correcto ([PR #4967](https://github.com/wevm/viem/pull/4967), [PR #4980](https://github.com/wevm/viem/pull/4980)) | Impacto: operator wallet stability. Approval flows: no afecta directamente pero previene stuck txs en approve si nonce expira. |
| 2.55.14 | Various bugfixes (see release) | Patch — sin impacto en approval flows |
| 2.55.15 | Various bugfixes (see release) | Patch — sin impacto en approval flows |
| 2.55.16 | SIWE validation enforce RFC 3339 date-time strings ([PR #4990](https://github.com/wevm/viem/pull/4990)) | Impacto: SIWE nonce verificacion ahora exige formato RFC 3339 estricto. Si el worker envia dates no RFC 3339, `verifySiweMessage` fallará con error de formato. Verificar que backend SIWE use `new Date().toISOString()` para el `iat` claim del message. No afecta approval directamente, pero el workflow approve→deposit requiere SIWE autentico. |
| 2.55.17 | Isthmus upgrade — `getOperatorFee` del Gas Price Oracle mejora gas estimation precision ([PR #4290](https://github.com/wevm/viem/pull/4290)) | Impacto: EIP-1559 gas estimation mas precisa en OP Stack Ronin. `maxPriorityFeePerGas` floor de 20 gwei ahora calculado via `getOperatorFee` del GPO en vez de hardcode. **No cambia la API de `estimateGas` ni de `writeContractAsync`** — viem usa el nuevo GPO internamente. Los flows de approve/deposit ya se benefician de estimation mas precisa automaticamente. |
| 2.55.18 | Various bugfixes | Patch — sin impacto en approval flows |
| 2.55.19 | Morph Tachyon y YNX Testnet chain additions; multisig implementation update ([release](https://github.com/wevm/viem/releases/tag/viem%402.55.19)) | Patch — sin impacto en approval flows. Nuevas chains no relevantes para Ronin USDC workflow. |
| 2.57.6 | `parseEventLogs` filter fix — no longer drops matches when integer filters are JS numbers while decoded values are bigints ([PR #5428](https://github.com/wevm/viem/pull/5428)) | **Impacto: directo.** Al filtrar Approval/Transfer por `value` (BigInt en decoded, JS Number en filter), versiones anteriores podian ignorar matches validos. Ahora `parseEventLogs({ args: { value: expectedAmount } })` con `expectedAmount` como JS Number funcionara correctamente. Recomendacion: si se usa `parseEventLogs` con `args` numericos, usar `bigint` para filtros de `value`/`amount` para ser explicito. |

**dist-tag `latest` de viem en npm es 2.57.17** (2026-11-10; fuente: https://registry.npmjs.org/viem). El proyecto declara `"viem": "^2.56.7"` en `apps/web/package.json` (verificado 2026-10-06). El rango `^2.56.7` := `>=2.56.7 <3.0.0` **incluye** 2.57.x — el caret NO protege contra 2.57.0. El proyecto resuelve **2.56.7** únicamente por `pnpm-lock.yaml` (CI: `pnpm install --frozen-lockfile`); un `pnpm update` desbloqueado pulleria viem 2.57.17, lo cual introduciria los breaking changes de §1.5 — por eso tratar el bump como una migration controlada, no como algo que el range bloquee. El salto 2.55 → 2.56 trae breaking changes **solo en `viem/tempo`** (ver §1.3.2) que CryptoDuels no usa, asi que **no hay trabajo de migracion** para exact-approve: las firmas de `useSimulateContract`/`useWriteContract`/`useReadContract`, `erc20Abi` y `parseEventLogs` no cambian. Upgrade a ≥2.55.14 sigue siendo **seguro** para approval flows (withRetry, SIWE RFC 3339, Isthmus GPO son mejoras internas que solo refuerzan seguridad). **Nota sobre viem 2.56.2–2.56.7:** parches menores y `parseEventLogs` RpcLog normalization mejorada — sin impacto en approval flows. **Gota a documentar:** viem viene rompiendo `viem/tempo` en *minors* (2.54, 2.55.8, 2.56.0) y un caret range auto-pullea la rotura — hoy es inerte porque nada importa `viem/tempo`; si alguna se adopta Tempo, fijar version exacta o `~2.56.7`. Recomendacion: mantener `^2.56.7` (cubre 2.56.x) y verificar con `pnpm why viem` tras el proximo bump de CI.

**Breaking changes viem 2.56.x en entrypoints:** viem 2.56.x removio los entrypoints `viem/abi`, `viem/contract`, `viem/wallet` — las funciones deben importarse directamente desde `'viem'` ([fuente: viem migration guide](https://github.com/wevm/viem/blob/main/site/pages/docs/migration-guide.mdx)). viem 2.57.0 removio adicionalmente `viem/public` (§1.5.1). El proyecto **no usa ninguno de estos entrypoints removidos** — verificado en toda la codebase: todas las imports de viem son `from "viem"` (no `from "viem/contract"` ni similares). La skill en §2.x ya usa el canon correcto (`import { parseEventLogs, erc20Abi, type Hash } from "viem"`).

---

## 1.5. viem 2.57.0 — Breaking

**viem 2.57.0** fue publicado el 2026-09-29 con breaking changes significativos. El pin del proyecto es `"viem": "^2.56.7"` (= `>=2.56.7 <3.0.0`) — el caret **SÍ incluye** 2.57.x (`semver.satisfies("2.57.0", "^2.56.7")` → `true`). El proyecto resuelve **2.56.7** únicamente por `pnpm-lock.yaml` (CI: `pnpm install --frozen-lockfile`); un `pnpm update` desbloqueado instalaria viem 2.57.17 (`latest`, 2026-11-10). Tratar el bump como una migration controlada, no como algo que el range bloquee.

### 1.5.1. Modular entrypoints eliminados

viem 2.57.0 REMOVIO los entrypoints modulares:
- `viem/abi` → eliminar
- `viem/contract` → eliminar
- `viem/public` → eliminar
- `viem/wallet` → eliminar

Las funciones deben importarse directamente desde `'viem'` ([fuente: viem 2.57.0 migration guide](https://github.com/wevm/viem/blob/main/site/pages/docs/migration-guide.mdx)).

**CryptoDuels impact:** El proyecto **ya usa el canon correcto**. Verificado en toda la codebase: todas las imports son `from "viem"` (no `from "viem/contract"` ni similares). La skill en §2.x ya importa `import { parseEventLogs, erc20Abi, type Hash } from "viem"` — cero impacto.

### 1.5.2. `logIndex` / `transactionIndex` de `bigint` → `number` en `Log` y `TransactionReceipt`

En `viem` 2.57.0, los campos `logIndex` y `transactionIndex` en `Log` y `TransactionReceipt` pasaron de `bigint` a `number` ([fuente: viem 2.57.0 migration guide](https://github.com/wevm/viem/blob/main/site/pages/docs/migration-guide.mdx)).

**CryptoDuels impact CRITICAL para `parseEventLogs`:**

```typescript
// viem < 2.57: logs[].logIndex es bigint
// viem >= 2.57: logs[].logIndex es number
const logs = parseEventLogs({
  abi: erc20Abi,
  eventName: "Approval",
  logs: receipt.logs,
  args: { owner: ownerAddress, spender: VAULT_ADDRESS },
});
// logs[0].logIndex ahora es number, no bigint
```

**Si tu codigo compara `logIndex` con `bigint` (ej. `=== 0n`), se rompe.** Migrar a comparaciones con numero: `logIndex === 0`. **`verifyApprovalEvent` y `verifyDepositEvent` (§2.4) no comparan `logIndex`, asi que no se ven afectados directamente.** El cambio es transparente si solo se leen los campos `owner`, `spender`, `value` de `Approval`, y `player`, `amount` de `Deposited`.

**Recomendacion para el bump a `^2.57.x`:** Revisar todo el codebase que acceda a `.logIndex` o `.transactionIndex` en logs/transaction receipts. La mayoria de casos en CryptoDuels son `parseEventLogs` por nombre de evento, donde el campo se ignora — sin impacto.

> **Nota de test fixtures (evidencia `path:line`):** Los test mocks en `apps/web/src/wallet/hooks/useDepositFlow-advanced.test.ts:217` y `useDepositFlow-test-helpers.ts:101` usan `logIndex: 0` / `logIndex: 1` como numeros planos (no `0n` / `1n`). Esto es compatible con viem 2.57.x donde `logIndex` es `number`, pero en viem 2.56.x el tipo `Log.logIndex` es `bigint`. Los tests siguen pasando porque los mocks son objetos loosely typed y Vitest no valida tipos en runtime. Al hacer bump a `^2.57.0`, estos valores planos seran tipados correctamente. Si se bumpa antes de 2.57.0 y se agrega strict typing a los mocks, cambiar a `0n` / `1n`.
>
> **Worker side:** `apps/worker/scripts/capture-golden-events.ts:78` declara `logIndex: number` en la interfaz de fixtures golden, y `apps/worker/src/events/commands/cqrs-handlers.ts:19` usa `readonly logIndex: number` — esto ya fue preparado para viem 2.57.x (el idempotency key `txHash:logIndex` es stable como string representation en ambos tipos). `apps/worker/src/events/commands/resolved-types.ts:14` mismo patrion `readonly logIndex: number`.

### 1.5.3. `prepareRequest` → `prepareTransactionRequest`

La funcion `prepareRequest` en `viem/actions` fue renombrada a `prepareTransactionRequest` ([fuente: viem 2.57.0 migration guide](https://github.com/wevm/viem/blob/main/site/pages/docs/migration-guide.mdx)).

**CryptoDuels impact:** **Cero**. Esta funcion se usa para preparar transacciones EIP-1559 antes de enviar (gas estimation, nonce, etc.), no para contract interactions. Los flows de approve/deposit usan `useWriteContract` / `writeContractAsync` que no llaman `prepareRequest` directamente. Si algun hook de CryptoDuels usa `prepareRequest` explicitamente, se renombrara a `prepareTransactionRequest`.

### 1.5.4. Veredicto para CryptoDuels

| Change | Impacto | Acción para bump |
|--------|---------|------------------|
| Entrypoints removidos | Cero (ya importamos desde `'viem'`) | Ninguna |
| `logIndex`/`transactionIndex` → number | Bajo (siempre que no compares con `bigint`) | Revisar cualquier `.logIndex` comparison |
| `prepareRequest` rename | Cero (no se usa) | Ninguna |

**Recommendation:** Bump a `"viem": "^2.57.0"` en la proxima actualizacion de dependencias es **seguro**. El unico lugar de friccion son comparaciones de `logIndex` con `bigint`. Todo lo demas es transparente. El caret `^2.57.0` protege contra v3 igual que `^2.56.7` protege contra v3 hoy.

### 1.5.5. viem 2.57.6 → 2.57.17 (post-2.57.0 patch series)

**viem 2.57.6–2.57.17:** parches de estabilidad y nuevas features relevantes. Ninguna breaking change. Ver [2.57.6](https://github.com/wevm/viem/releases/tag/viem%402.57.6), [2.57.11](https://github.com/wevm/viem/releases/tag/viem%402.57.11), [2.57.12](https://github.com/wevm/viem/releases/tag/viem%402.57.12), [2.57.17](https://github.com/wevm/viem/releases/tag/viem%402.57.17).

**Novedades relevantes para CryptoDuels:**

- **2.57.6 `parseEventLogs` filter fix** ([PR #5428](https://github.com/wevm/viem/pull/5428)): al filtrar por argumentos numericos (ej. `args: { value: expectedAmount }`), versiones anteriores dejaban caer matches cuando los valores decoded eran `bigint` y los filters eran JS `number`. CryptoDuels usa `parseEventLogs` con `args: { owner, spender }` en approve y `args: { player }` en deposit — ningun filtro numerico directo, asi que **sin impacto en los helpers actuales**. Pero si se usa `parseEventLogs` con `value` o `amount` numerico como filtro, el fix garantiza que los matches no se pierdan.

- **2.57.11 cacheTime para block numbers** ([PR #5274](https://github.com/wevm/viem/pull/5274)): `cacheTime` default ahora `min(pollingInterval, chain.blockTime / 2)`. Para Ronin (~2s block time), cache default ~1s en vez de valores estaticos. Mejora la frescura de `allowance`/`balanceOf` reads automaticamente.

- **2.57.12 `waitForTransactionReceipt` replacement detection** ([PR #5284](https://github.com/wevm/viem/pull/5284)): cuando un usuario hace bump de gas (nonce bump), viem detecta el reemplazo antes del primer poll. `onReplaced` se dispara tambien para confirmations > 1. **Directamente relevante al flujo approve/deposit** donde los usuarios bump gas para acelerar. Cualquier hook que use `waitForTransactionReceipt` con `onReplaced` se beneficia.

**Nota sobre viem v3:** `3.0.0-next.13` (dist-tag `next`) sigue en prerelease. `^2.57.0` := `>=2.57.0 <3.0.0` — **no auto-pull v3**. El migration a v3 sera manual, como siempre.

---

## 1.3.1. tanto-widget

**Actual pin:** `^0.0.5` en `apps/web/package.json`.
**Latest on npm:** 0.0.5 ([dist-tags](https://registry.npmjs.org/-/package/%40sky-mavis%2Ftanto-widget/dist-tags)). **0.0.6 existe solo como release de GitHub y no esta publicada en npm**, asi que no es instalable via el registry.

**0.0.6:** solo disponible como release de GitHub ([release](https://github.com/skymavis/tanto-kit/releases/tag/tanto-widget/0.0.6)), no en npm.

**0.0.6 → 0.0.5:** Single patch, backward compatible — no breaking changes for approval flows that use tanto-widget `WalletButton` / `TantoWidget` / `TantoEmbeddedWidget`. No modifica API de tanto-widget, no cambia `useAccount`/`useConnectors` de wagmi.

**CryptoDuels impact:** El bump `^0.0.5` → `^0.0.6` es trivial. Se hace en la proxima actualizacion de dependencias (no en este PR de skill). tanto-widget sigue apuntando a **Wagmi v2** — la decision de migrar a v3 en tanto-widget es gateada por este factor independientemente de viem.

> **Nota de version:** wagmi latest estable = 3.7.7 (2026-08-27), pero tanto-widget 0.0.6 no soporta v3 (requiere wagmi v2). Latest wagmi v2 = 2.19.5 con peer `viem: 2.x`. **No migrar wagmi a v3 hasta que tanto-widget publique una version compatible.**

---

## 1.3.2. viem 2.56.x — Breaking SOLO en `viem/tempo` (sin impacto CryptoDuels)

viem **2.56.0** (2026-08-26) concentra todos sus cambios *Minor/Breaking* en el namespace experimental `viem/tempo` ([fuente: viem@2.56.0](https://github.com/wevm/viem/releases/tag/viem%402.56.0), PR [#5040](https://github.com/wevm/viem/pull/5040)):

| Breaking (`viem/tempo` solo) | Cambio | Impacto CryptoDuels |
|------------------------------|--------|---------------------|
| `Abis.abis` → `Abis.all` | renombrado del agregador de ABIs, ahora incluye Earn y Zone | Ninguno — Tempo no se usa |
| Exports de `viem/tempo/zones` movidos a `viem/tempo` | reubicacion del import (`zoneModerato` etc.) | Ninguno |
| Factorias curried de Zone network → definiciones built-in + `Zone.from` para cadenas custom | rediseño de la API de Zone | Ninguno |
| Registros de portal por-cadena → `Addresses.zonePortal(id)` determinista | resolucion de Zone Portal | Ninguno |

*Patch* de 2.56.0 (`zone.getPortalInfo`, `tempo.earn.bindEngine`, `Selectors`, explorer Berachain Bepolia) y **2.56.1** (2026-08-31; unico fix: declaration emit de cadenas Tempo inferidas, [#5052](https://github.com/wevm/viem/pull/5052); [fuente: viem@2.56.1](https://github.com/wevm/viem/releases/tag/viem%402.56.1)) tampoco tocan la API de contratos/ERC-20. **2.56.2–2.56.7:** parches de estabilidad — `parseEventLogs` RpcLog normalization mejorada ([fuente: viem releases](https://github.com/wevm/viem/releases)); sin impacto en approval flows.

**Veredicto:** CryptoDuels **no importa `viem/tempo`** (ni Tempo Zone ni Earn), por lo que el salto 2.55 → 2.56 es **transparente para `useDepositFlow`, approve/deposit y `parseEventLogs`**. Confirmado contra la release notes: ninguna firma de `approve`/`allowance`/`balanceOf` ni `erc20Abi` cambia. Unica accion: si en el futuro se adopta Tempo, aplicar la gota del caret range de §1.3 (pin exacto/`~`).

---

## 1.4. USDC Constants (Ronin)

```typescript
// packages/shared/src/constants.ts
export const USDC_MAINNET = "0x0b7007c13325c48911f73a2dad5fa5dcbf808adc" as const;
export const USDC_SAIGON  = "0x067FBFf8990c58Ab90BaE3c97241C5d736053F77" as const;
export const USDC_DECIMALS = 6;

// Use env var resolved at runtime — never hardcode per environment in component code
export const USDC_ADDRESS = process.env.NEXT_PUBLIC_USDC_ADDRESS as `0x${string}`;
export const VAULT_ADDRESS = process.env.NEXT_PUBLIC_VAULT_ADDRESS as `0x${string}`;
```

**USDC on Ronin: CCIP Bridged — no EIP-2612 `permit()`, no EIP-3009, no Permit2. Classic `approve` + `transferFrom` only.** See `references/approval-alternatives.md` for full landscape.

When using viem 2.54+ and needing to resolve USDC by symbol (e.g. in a balance query page), either:
- Use `useReadContract` with explicit `erc20Abi` (CryptoDuels recommended pattern)
- Or pass `tokens: [defineToken({...})]` to the viem client

---

## 2.1. Exact Approval Rule

**ALWAYS exact amount. NEVER `MaxUint256`.**

```typescript
import { parseUnits } from "viem";

// CORRECT — exact amount only
const amount = parseUnits("10.00", 6); // 10_000_000n
approve(VAULT_ADDRESS, amount);         // only 10 USDC exposed

// WRONG — never do this
// Never hardcode or use MaxUint256 — entire wallet drained if vault is compromised
```

**Security rationale:** A compromised or upgraded contract can only drain the exact approved amount. The extra transaction per deposit is an intentional UX tradeoff for user safety. **Drainer attacks in 2022–2023 exploited dormant unlimited allowances — exact approval is the structural defense.**

---

## 2.2. Core Hook: useDepositFlow

```typescript
import { useWriteContract, useWaitForTransactionReceipt } from "wagmi";
import { parseUnits, erc20Abi } from "viem";

export function useDepositFlow() {
  const { writeContractAsync } = useWriteContract();
  const [step, setStep] = useState<"idle"|"approving"|"depositing"|"confirming"|"error">("idle");

  async function deposit(amount: string) {
    setStep("approving");
    const parsed = parseUnits(amount, 6);

    // Step 1: Exact approval
    const approveHash = await writeContractAsync({
      address: USDC_ADDRESS, abi: erc20Abi,
      functionName: "approve", args: [VAULT_ADDRESS, parsed],
    });
    await waitForTransactionReceipt(config, { hash: approveHash });

    // Step 2: Deposit
    setStep("depositing");
    const depositHash = await writeContractAsync({
      address: VAULT_ADDRESS, abi: vaultAbi,
      functionName: "deposit", args: [parsed],
    });
    setStep("confirming");
    await waitForTransactionReceipt(config, { hash: depositHash });
    setStep("idle");
  }

  return { deposit, step };
}
```

- `parseUnits(amount, 6)` para USDC (6 decimales). Ver money-decimal-handling skill.
- `USDC_ADDRESS` y `VAULT_ADDRESS` en packages/shared/
- 2 pasos UI: Approving -> Depositing -> Confirming

## 2.3. Pre-Validation con useSimulateContract

```typescript
const { data: sim, error: simError } = useSimulateContract({
  address: VAULT_ADDRESS, abi: vaultAbi,
  functionName: "withdraw",
  args: [parseUnits(amount, 6)],
  query: { enabled: parsed > 0n && parsed <= balance },
});
```

- Detecta reverts antes del modal (InsufficientBalance, PlayerInDuel)
- No simular deposit 2-step (allowance recien creada)
- Ver §Error Handling Patterns en references/approval-alternatives.md

## 2.4. On-Chain Event Verification (viem `parseEventLogs` / `decodeEventLog`)

After each tx mines, **verify the outcome against events** — not just a successful receipt. `status: 'success'` only means the tx didn't revert; it doesn't confirm the contract recorded the right value. AGENTS.md explicitly requires: *"Verificar resultado de la tx vs evento on-chain"*.

**Two patterns, one goal:**

| Pattern | Best for | Function |
|---------|----------|----------|
| `parseEventLogs({ abi, eventName, logs, args })` | Multi-ABI scenarios, filtering by eventName/args | Returns array of matching events with typed `args` |
| `decodeEventLog({ abi, data, topics })` per log | Single-ABI scenarios (simpler loop) | Returns single decoded event or throws |

**CryptoDuels production code** (§2.2 `useDepositFlow`) uses `decodeEventLog` per log (simpler for single-contract flow):
```typescript
// apps/web/src/wallet/hooks/useDepositFlow.ts:258-270
import { decodeEventLog, erc20Abi } from "viem";

for (const log of depositReceipt.logs) {
  const event = decodeEventLog({ abi: vaultAbi, data: log.data, topics: log.topics });
  if (event.eventName === "Deposited" && "amount" in event.args) {
    confirmedAmount = event.args.amount as bigint;
    break;
  }
}
```

**For multi-ABI / filtered scenarios** (approval + deposit in one receipt, or cross-contract verification), use `parseEventLogs`:
```typescript
import { parseEventLogs, erc20Abi } from "viem";

const approvals = parseEventLogs({
  abi: erc20Abi,
  eventName: "Approval",
  logs: receipt.logs,
  args: { owner: ownerAddress, spender: VAULT_ADDRESS },
});
// approvals[].args.value === expectedAmount
```

**Two helpers, one per step (paste-ready, for multi-ABI scenarios):**

| Helper | Reads | Throws when |
|--------|-------|------------|
| `verifyApprovalEvent(publicClient, txHash, expectedAmount, owner)` | `Approval(owner, spender, value)` filtered by `owner` + `VAULT_ADDRESS` | Event missing OR `value !== expectedAmount` |
| `verifyDepositEvent(publicClient, txHash, expectedAmount, player)` | `Deposited(player, amount)` from vault ABI | Event missing OR `amount !== expectedAmount` |

> **viem 2.57.x note:** `parseEventLogs` and `decodeEventLog` both return event args as typed. Neither function is affected by the `logIndex`/`transactionIndex` type change — those fields are on the raw `Log` objects, not on decoded event args. `parseEventLogs({ args: { owner, spender } })` filters by args, not by `logIndex`, so the change is fully transparent.

**Integration in `useDepositFlow` (§2.2):** after `waitForTransactionReceipt` resolves for each step, call the corresponding verify helper. If it throws, surface a specific error (`"La aprobacion no coincide con el monto solicitado"`) rather than marking the step as done.

Why verify events vs the receipt: a buggy contract could write the wrong amount without reverting. The event `value`/`amount` field is the **source of truth** of what the contract actually recorded — for a financial app, that's the only acceptable confirmation.

> **Ronin USDC event signature:** `Approval(indexed address owner, indexed address spender, uint256 value)` — standard ERC-20, no extensions.

Full code of both helpers (paste-ready): [`references/approval-alternatives.md`](references/approval-alternatives.md) §8.

---

## 2.5. Wagmi `useWaitForTransactionReceipt` — TanStack Query States

> Full hook pattern + state-to-UX mapping: `references/approval-alternatives.md` §7.

**Quick decision:** use **reactive** (`useWaitForTransactionReceipt`) for standalone flows (e.g., revoke), use **imperative** (`publicClient.waitForTransactionReceipt` in `useDepositFlow`) for sequential multi-step flows — keeps the state machine centralized.

| Wagmi state | `DepositStep` equivalent | UI label |
|-------------|--------------------------|----------|
| `isPending: true` after hash | `approve-confirming` / `deposit-confirming` | "Confirmando en blockchain..." |
| `isSuccess: true` | `done` | "Confirmado" |
| `isError: true` | `error` | "La transaccion falló" |

---

## 2.6. Using Client Token Balance (viem 2.54+ Compatibility)

When a standalone component needs `client.token.getBalance()` (e.g., a balance query utility), viem 2.54+ requires either:

**Option A: Pass the token via viem client config (recommended if using Token Actions)**
```typescript
import { createPublicClient, http } from "viem";
import { ronin } from "viem/chains";
import { defineToken } from "viem/tokens";

const usdcRonin = defineToken({
  address: "0x0b7007c13325c48911f73a2dad5fa5dcbf808adc",
  decimals: 6,
  symbol: "USDC",
  name: "USD Coin",
  chainId: 2020,
});

const client = createPublicClient({
  chain: ronin,
  tokens: [usdcRonin],  // required for viem >= 2.54
  transport: http(),
});
```

**Option B: Use explicit read (recommended for CryptoDuels)**
```typescript
import { erc20Abi } from "viem";
const balance = await publicClient.read({
  address: USDC_ADDRESS,
  abi: erc20Abi,
  functionName: "balanceOf",
  args: [address],
});
// Returns bigint — NOT affected by viem 2.54 changes
```

When using `client.token.getBalance()` or `client.token.getAllowance()` after viem 2.54, the return type changed from `bigint` to `Amount`:
```typescript
// viem < 2.54: bigint
// viem >= 2.54: { amount: bigint; decimals: number; formatted: string }
const result = await client.token.getBalance({ account, token: "usdc" });
const rawBalance = result.amount;       // bigint
const decimals = result.decimals;        // number
const formatted = result.formatted;       // string
```

---

## 2.7. Cross-Section Quick Reference

| Section | What |
|---------|------|
| §1.1 | Wagmi 3.x breaking changes |
| §1.2 | viem 2.54+ `tokens[]` config requirement (breaking) |
| §1.3 | viem 2.55.x new features (2.55.0–2.55.19) |
| §1.3.1 | tanto-widget — pin `^0.0.5` vs latest 0.0.6 |
| §1.3.2 | viem 2.56.x breaking — scoped to `viem/tempo`, no CryptoDuels impact |
| §1.4 | USDC constants (Ronin) |
| §1.5 | viem 2.57.x breaking — entrypoints, logIndex/transactionIndex types, prepareTransactionRequest |
| §2.1 | Exact approval rule |
| §2.2 | Core `useDepositFlow` hook |
| §2.3 | `useSimulateContract` pre-validation |
| §2.4 | `parseEventLogs` + `decodeEventLog` on-chain verification (two patterns) |
| §2.5 | `useWaitForTransactionReceipt` reactive pattern |
| §2.6 | Client token balance (viem 2.54+ compatibility) |
| §3 | Error parser — `BaseError.walk()` |
| §4 | `DepositButton` UI |
| §5 | Allowance management & revocation |
| §6 | BigInt display & validation |
| §7 | Partial completion recovery |
| §8 | Security checklist |
| §9 | Common pitfalls |

---

## Material de referencia

El contenido de profundidad de este documento vive en [`references/3-error-parser-viem-typed-errors.md`](references/3-error-parser-viem-typed-errors.md): 3. Error Parser (viem typed errors), 4. DepositButton — UI integration, 5. Allowance Management & Revocation, 6. BigInt Display & Validation, 7. Partial Completion Recovery, 8. Security Checklist, 9. Common Pitfalls, 10. Related Patterns.
