---
# Verified: 2026-12-01 (version sections re-verified against npm registry dist-tags + viem/wagmi releases) — viem `2.57.16` exact pin in apps/web/package.json (dist-tag `latest` = 2.58.8, 2026-11-26; no breaking changes 2.57.16→2.58.8 — 2.58.0 is a perf minor plus patch-only 2.58.1–2.58.8, https://github.com/wevm/viem/releases; `next` = 3.0.0-next.16, v3 still preview, https://registry.npmjs.org/viem), wagmi ^2 (project; latest v3 stable = 3.7.12, 2026-11-30, https://github.com/wevm/wagmi/releases), TanStack Query ^5.107.1 (latest 5.108.4, https://registry.npmjs.org/@tanstack/query-core), @sky-mavis/tanto-widget ^0.0.5 (npm latest 0.0.5, published 2025-12-02 — no newer release; peerDeps `viem: 2.x`, `wagmi: 2.x`). GitHub Advisory DB: 0 advisories for viem, 0 for wagmi (https://github.com/advisories?query=viem, https://github.com/advisories?query=wagmi). Circle: look up USDC addresses per chain, never hardcode — use `packages/shared/src/constants/addresses.ts` (https://developers.circle.com/llms.txt). Ronin L2 hardfork completed 2026-05-12 (block 55,577,490). Skynet RPC SUNSET → use Alchemy/Chainstack/dRPC.
name: game-result-verification
description: On-chain game result verification in React for CryptoDuels — watching DuelResolved events (Wagmi v2 + viem, v3 migration covered), cross-validating WS notifications against chain, deterministic seed interpretation per game type (CoinFlip/Dice/HigherLower), verification state machine (pending → optimistic → verified → finalized → mismatch), useDuelResultVerification hook, polling fallback, race condition handling, and security model for fund-related result display.
trigger: "cuando implementes verificación de resultado on-chain, watch de evento DuelResolved, o mostres resultados de duelos en el frontend"
scope: web3
auto_invoke:
  - "verificar resultado de duelo contra blockchain"
  - "implementar useDuelResultVerification"
  - "mostrar resultado verificado on-chain"
  - "watch DuelResolved event en React"
  - "seed interpretation por game type"
  - "replay de duelo o historial de duelos"
  - "fairness disclosure o verificación pública"
  - "página /verify para verificar duelos"
  - "polling fallback para eventos on-chain"
  - "getContractEvents para historial de duelos"
  - "testing WS security"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  filePattern:
    - "**/verification/**"
    - "**/verify/**"
    - "**/games/**/*.tsx"
    - "**/duel-result/**"
    - "**/useVerify*"
    - "**/useDuelResult*"
    - "**/DuelResult*"
    - "**/result-verification*"
    - "**/replay/**"
    - "**/history/**"
    - "**/verify/page*"
  bashPattern:
    - "verification"
    - "verify"
    - "DuelResolved"
  priority: 85
---

# Game Result Verification — CryptoDuels

Verify duel outcomes on-chain before showing authoritative results. The WS notification is optimistic; the `DuelResolved` event is canonical.

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files upfront. Only load when needed:
> - `references/hook-implementation.md` — load only when implementing `useDuelResultVerification` or `DuelResultVerifier`
> - `references/replay-fairness.md` — load only when implementing replay data model, `/verify` page, or fairness UX

**Complementary skills (do NOT duplicate):**
- `frontend-web3` → Wagmi hooks, `useWatchContractEvent` setup
- `add-game` → game plugin system, `interpretResult` per game
- `framer-motion-game-animations` → result animations tied to seed
- `defi-security` → trust model, why verification matters

---

## Wagmi v3 Migration (v2 → v3.7.12)

Wagmi v3.0.0 was released 2026-11-19 with major breaking changes ([wagmi@3.0.0 release](https://github.com/wevm/wagmi/releases/tag/wagmi%403.0.0)). The `useWatchContractEvent` hook used by `useDuelResultVerification` continues to work, but the surrounding ecosystem changed:

| v2 (old) | v3 (current) | Impact on this skill |
|----------|-------------|---------------------|
| `useAccount` / `useAccountEffect` / `useSwitchAccount` | `useConnection` / `useConnectionEffect` / `useSwitchConnection` | Renamed **hooks** ([migrate-from-v2-to-v3](https://wagmi.sh/react/guides/migrate-from-v2-to-v3)). v2 docs live on at [2.x.wagmi.sh](https://2.x.wagmi.sh/react) |
| `getAccount()` | `getConnection()` | Renamed. Import from `@wagmi/core` |
| `switchAccount()` | `switchConnection()` | Renamed. Import from `@wagmi/core` |
| `watchAccount()` | `watchConnection()` | Renamed. Import from `@wagmi/core` |
| `switchAccountMutationOptions` | `switchConnectionMutationOptions` | Renamed. Import from `@wagmi/core/query` |
| Connector deps embedded in wagmi | Connector deps = **optional peer deps** ([#4857](https://github.com/wevm/wagmi/pull/4857)) | Must install the connector's own dependency explicitly (e.g. `metaMask` → `@metamask/sdk`, `coinbaseWallet` → `@coinbase/wallet-sdk`, `walletConnect` → `@walletconnect/ethereum-provider`). Source: [wagmi@3.0.0 release](https://github.com/wevm/wagmi/releases/tag/wagmi%403.0.0) |
| `useWatchContractEvent(...)` | Same API | Imported from `wagmi` — **no rename** ([wagmi v3 docs](https://wagmi.sh/react/api/useWatchContractEvent)) |

**Breaking change in wagmi 3.7.4:** `Hooks.zone.useDepositStatus` has been removed entirely ([wagmi 3.7.4 release](https://github.com/wevm/wagmi/releases/tag/wagmi%403.7.4)). Migrate to `useWaitForTempoBlock` if cross-chain deposit status monitoring was used. This does NOT affect `useDuelResultVerification` directly, but review any cross-chain deposit flow code.

**wagmi 3.7.8 → 3.7.12 (latest stable, 2026-11-30):** patch-only releases — dependency bumps to `@wagmi/core@3.6.10` and `@wagmi/connectors@8.2.5`, no hook API changes since the last verify ([wagmi releases](https://github.com/wevm/wagmi/releases), [wagmi dist-tags](https://registry.npmjs.org/wagmi)). `useWatchContractEvent` is unchanged across all of 3.x.

**Relevant viem 2.55.x changes for OP Stack (Ronin):**

- **Nonce expiring fix** (viem 2.55.13): `eth_getTransactionByBlockNumberAndIndex` no longer consumes nonces when the chain pre-selects an expiring nonce ([#4967](https://github.com/wevm/viem/pull/4967)). Relevant if polling fallback uses sequential nonce-based RPC calls — prevents silent nonce drift during VRF wait.
- **`withRetry` hanging fix** (viem 2.55.11): Fixed hanging when retry callback throws an error ([#4949](https://github.com/wevm/viem/pull/4949)). Relevant for polling fallback reliability — `useWatchContractEvent` retry logic now fails fast instead of hanging indefinitely.
- **`waitForTransactionReceipt` fix for reverted txs** (viem 2.55.9+): Fixed stuck `pending` status for reverted transactions — now resolves with correct status ([#5190](https://github.com/wevm/viem/pull/5190)). Relevant for polling fallback when verifying `DuelResolved` via `getTransactionReceipt` before event arrival.
- **OP Stack receipts** (viem 2.55.0): `blockReceipts` response now includes `depositNonce` + `depositReceiptVersion` on OP Stack chains like Ronin ([#4817](https://github.com/wevm/viem/pull/4817)). When reading transaction receipts for `DuelResolved` verification, the receipt object shape changed.
- **EIP-1898 blockHash params** (viem 2.55.1): `verifySiweMessage` now handles `blockHash`-based historical verification with `requireCanonical` flag ([#4823](https://github.com/wevm/viem/pull/4823)). Relevant if SIWE verification intersects result workflows.
- **`portalAddresses` removed** (viem 2.55.8): Removed `portalAddresses` from `viem/tempo` — replaced by Zone E metadata ([viem 2.55.8 release](https://github.com/wevm/viem/releases/tag/viem%402.55.8)). If any code references `portalAddresses`, migrate to the new Zone E metadata API.
- **OP Stack gas estimation — Isthmus upgrade** (viem 2.55.17): `getOperatorFee` del Gas Price Oracle mejora precisión de gas estimation en OP Stack chains — `maxPriorityFeePerGas` floor de 20 gwei en Ronin L2 se gestiona mejor ([#4290](https://github.com/wevm/viem/pull/4290)). Relevant para polling fallback que usa `simulateContract` para pre-calcular gas de transacciones on-chain.
- **`simulateCalls` asset discovery fix** (viem 2.55.13): `simulateCalls` ahora maneja reverting assets correctamente — no crash cuando un call revert dentro de un bundle ([#4997](https://github.com/wevm/viem/pull/4997)). Muy bajo impacto para CryptoDuels (no usa simulateCalls), pero documentado para futuras mejoras de gas estimation.
- **EIP-4361 SIWE strict RFC 3339** (viem 2.55.16): viem ahora valida timestamps SIWE en formato RFC 3339 estricto ([#4990](https://github.com/wevm/viem/pull/4990)). Bajo impacto — verificacion de resultados no usa SIWE directamente, pero relevante si SIWE verification se intersecta con flujos de resultado.
- **`validateTypedData` safety** (viem 2.55.11): `validateTypedData` ahora rechaza non-standard `uint`/`int` aliases sin `[]`/`[]` ([#4961](https://github.com/wevm/viem/pull/4961)). Seguridad EIP-712 — protege contra ABI ambiguity en sign messages que puedan intersectar flujos duel result.
- **Batched multicall** (viem 2.55.5): Added batched concurrent `multicall` actions within a single aggregate call for improved performance on multi-balance queries ([#4865](https://github.com/wevm/viem/pull/4865)). Useful for batch-fetching player balances in the `/verify` page or duel history screens.

Minimum TypeScript bumped to 5.9.3.

### viem 2.56.x (2026-08-26 → 2.56.1 on 2026-08-31)

- **All breaking changes in 2.56.0 are scoped to `viem/tempo`** ([#5040](https://github.com/wevm/viem/pull/5040)): `Abis.abis` renamed to `Abis.all`, `viem/tempo/zones` exports moved into `viem/tempo`, curried Zone network factories replaced by built-in `Zone` definitions + `Zone.from`, and chain-specific portal registries replaced by `Addresses.zonePortal(id)` ([viem@2.56.0 release](https://github.com/wevm/viem/releases/tag/viem%402.56.0)). CryptoDuels does not import `viem/tempo` — the deposit-approval and result-verification paths (`getContractEvents`, `watchContractEvent`, `verifySiweMessage`) were unaffected by that upgrade.
- **viem 2.56.1** (2026-08-31): single `viem/tempo` patch — fixed declaration emit for inferred Tempo chains ([#5052](https://github.com/wevm/viem/pull/5052), [viem@2.56.1 release](https://github.com/wevm/viem/releases/tag/viem%402.56.1)). No impact on this skill.
- **viem 2.56.7** (historical; superseded by the current `2.57.16` pin — see "Project pin" below): patch releases between 2.56.1 and 2.56.7 include improvements relevant to `DuelResolved` event parsing:
  - **`parseEventLogs` RpcLog normalization** — improved normalization of raw RPC logs into typed `RpcLog` objects with consistent field shapes. When using `getContractEvents({ abi: vaultAbi, address: VAULT_ADDRESS, fromBlock, toBlock })` to fetch historical `DuelResolved` events, log args now parse more reliably across RPC providers that return slightly different raw log shapes ([viem 2.56.x changelog](https://github.com/wevm/viem/releases)). Directly relevant for the `/verify` page's historical lookup and the polling fallback's event normalization.
  - **Improved partial decoding of events** — previously, if an event had indexed and non-indexed parameters and some log topics were missing or malformed, the entire decode would silently fail. Now the decoder returns what it CAN parse instead of discarding the whole event ([viem 2.56.x changelog](https://github.com/wevm/viem)). Relevant for `extractAndVerifyDuelLog` — logs from some RPCs that have partial topic data will now decode at least the `duelId` and `winner` fields instead of being silently skipped.
- **viem v3 is on the horizon:** the npm `next` dist-tag is `3.0.0-next.16` ([viem dist-tags](https://registry.npmjs.org/-/package/viem/dist-tags)). Do not adopt a v3 major until stable; expect the verification path (`getContractEvents`/watch internals) to be re-verified at that point.

- **wagmi v3 is NOT available for CryptoDuels:** wagmi 3.x latest is 3.7.12 (stable since 3.0.0, 2026-11-19) but tanto-widget 0.0.5 declares `peerDependencies: { "viem": "2.x", "wagmi": "2.x" }` ([tanto-widget registry metadata](https://registry.npmjs.org/@sky-mavis/tanto-widget)). Do not adopt v3 in this repo — the widget's peer range blocks it.

**Project pin:** `viem: "2.57.16"` (**exact**, no caret — apps/web/package.json), `wagmi: ^2`. dist-tag `latest` de viem = **2.58.8** (2026-11-26; [viem dist-tags](https://registry.npmjs.org/-/package/viem/dist-tags)); `next` = **3.0.0-next.16** — v3 sigue en preview, no adoptar. A bump to 2.58.8 is a one-line pin change with **no breaking changes** between 2.57.16 and 2.58.8: 2.58.0 is a minor (performance only — ABI encode/decode, event logs, RLP, request batching, `multicall` and transaction preparation) and 2.58.1–2.58.8 are patch releases (SIWE hardening, EIP-712 backport, OP Stack Lagoon 22 withdrawals fix, `viem/tempo`/`viem/op-stack`/`viem/celo`, CCIP and ENS paths — none of which change this verification path's API; [viem releases](https://github.com/wevm/viem/releases), [viem@2.58.0 release](https://github.com/wevm/viem/releases/tag/viem%402.58.0)), but it must go through `pnpm install` + the full `pnpm ci:local` gate. Wagmi v3 latest is 3.7.12; the project stays on v2 — `useWatchContractEvent` behavior for this hook is unchanged either way.

### viem 2.57.0 — Breaking Changes

viem 2.57.0 was published 2026-09-29. **The project already pins `2.57.16`**, so every breaking change below is live in `apps/web` today — read this section as "what already applies", not "what is coming".

Source: [viem 2.57.0 release](https://github.com/wevm/viem/releases/tag/viem%402.57.0) · [viem@2.57.17 release](https://github.com/wevm/viem/releases/tag/viem%402.57.17) · [migration guide](https://github.com/wevm/viem/blob/main/site/pages/docs/migration-guide.mdx)

**Direct impact on game result verification:**

- **`logIndex` / `transactionIndex` changed from `bigint` to `number`** in `Log`, `TransactionReceipt`, and all viem types. This affects:
  - `parseEventLogs()` — return value `Log` objects now have `number` `logIndex`
  - `getContractEvents()` — returned logs have `number` `logIndex`
  - Manual log scanning in polling fallbacks
  - Any code comparing `logIndex` with `BigInt(0)` or `bigint` literals
  - **Already applied at the 2.57.16 pin**: `logIndex`/`transactionIndex` are `number` everywhere. If you write a new scan (polling fallback, history fetch), never compare them to `BigInt(0)` or `0n` — the project is past the migration, not in front of it.

- **Modular entrypoints removed**: `viem/abi`, `viem/contract`, `viem/public`, `viem/wallet` no longer exist — import from the main `viem` barrel only. If the skill's reference files import from subpaths, migrate to `import { ... } from 'viem'`.

- **`prepareRequest` renamed to `prepareTransactionRequest`** in `viem/actions` — low impact for this skill (not used in verification path).

**Bump policy**: the pin is exact (`"2.57.16"`), so nothing moves until someone edits `apps/web/package.json` and runs `pnpm install` (CI validates `--frozen-lockfile`). When bumping to `2.58.8`, diff this section against the [viem releases page](https://github.com/wevm/viem/releases) — 2.58.0 is a minor with no breaking changes (see below) and 2.58.1–2.58.8 are patches that leave this verification path's API unchanged.

**Patch from 2.57.0 → 2.57.5**: no additional breaking changes reported between 2.57.0 and 2.57.5 — they are patch releases on top of the 2.57.0 breaking base. The skill's code-level advice remains unchanged.

### viem 2.57.x — Patches (2.57.6–2.57.17)

Patch releases between 2.57.0 and 2.57.17 include improvements relevant to `DuelResolved` verification:

- **viem 2.57.17: `parseEventLogs` filter fix** — no longer drops matches when an integer event filter is passed as a JS number while the decoded value is a bigint. This matters directly for filtering `DuelResolved`-style events by numeric params. ([PR #5428](https://github.com/wevm/viem/pull/5428))

  Relevant for: historical lookup on the `/verify` page and the polling fallback's event normalization when filtering by `duelId`.

- **viem 2.57.12: `watchEvent` strict mode** — `watchEvent` now passes `strict: true` to the `getLogs` fallback, so non-matching logs are not emitted on RPCs without filter support. ([PR #5309](https://github.com/wevm/viem/pull/5309))

  Relevant for: Ronin HTTP-polling fallbacks where some RPCs may not support filter objects properly.

- **viem 2.57.12: `waitForTransactionReceipt` replacement detection** — dropped-and-replaced tx detected before first poll; `onReplaced` fires for confirmations > 1. ([PR #5284](https://github.com/wevm/viem/pull/5284))

  Relevant for: the polling fallback's receipt tracking — a replaced tx is no longer silently stuck.

- **viem 2.57.11: block-number `cacheTime` default** — is now `min(pollingInterval, chain.blockTime / 2)`. Cached block numbers stay fresh relative to Ronin block time. ([PR #5274](https://github.com/wevm/viem/pull/5274))

  Relevant for: any code using viem's block number cache (e.g., `useBlockNumber`) — stays in sync with Ronin's ~150ms block time.

### viem 2.57.18 → 2.58.0 — verification-relevant changes

- **`iterateLogs` + `getLogs({ blockRange })`** (2.57.18): viem now pages a block range itself and **splits the pages an RPC provider rejects** ([viem@2.57.18 release](https://github.com/wevm/viem/releases/tag/viem%402.57.18), [PR #5447](https://github.com/wevm/viem/pull/5447)). This supersedes the hand-rolled 200-block `for` loop in `references/replay-fairness.md` for `/verify` history and any backfill: pass `blockRange` to `getContractEvents`/`getLogs` (or use `iterateLogs`) and let viem split what the Ronin RPC refuses. **Not available at the current `2.57.16` pin** — it needs the 2.57.18 bump first; until then the manual chunk loop is what you have. Same for `signal` below.
- **`waitForTransactionReceipt({ signal })`** (2.57.18): the wait stops and rejects with the signal's reason ([release](https://github.com/wevm/viem/releases/tag/viem%402.57.18), [PR #5443](https://github.com/wevm/viem/pull/5443)). Use an `AbortController` in the polling fallback / resolver effect cleanup so an unmounted duel screen stops polling the receipt. Survives thousands of concurrent tabs because each unmount cancels its own pending RPC wait instead of leaving it queued against the shared transport.
- **`decodeAbiParameters` size cap** (2.57.18): decoded `bytes`/`string` are limited to 32× the input size, throwing `AbiDecodingSizeLimitExceededError` ([release](https://github.com/wevm/viem/releases/tag/viem%402.57.18), [PR #5483](https://github.com/wevm/viem/pull/5483)). `extractAndVerifyDuelLog`'s skip-not-throw contract now has a **new throw path**: catch this error and report it as `partial-decode`, never let it escape into render.
- **batched calls reject on result-count mismatch** (2.57.18): `call`/`multicall` reject every call in a batch when the result count ≠ call count ([PR #5465](https://github.com/wevm/viem/pull/5465)). Relevant if `/verify` batch-reads duel + player data through `multicall`.
- **viem 2.58.0** (2026-11-17, minor, no breaking changes): performance work across ABI encode/decode, **event logs**, RLP, hex/data utils, formatters, **request batching**, IPC, `multicall` and transaction preparation ([viem@2.58.0 release](https://github.com/wevm/viem/releases/tag/viem%402.58.0)). `parseEventLogs`/`decodeEventLog`/`formatLog` are the ones on this skill's hot path.
- **viem 2.58.1 → 2.58.8** (2026-11-19 → 2026-11-26, current `latest`): patch releases — `viem/tempo`, `viem/op-stack` (Lagoon DisputeGameFactory withdrawals fix for OP Stack Upgrade 22 "Lagoon" — relevant for Ronin post-L2), `viem/celo`, CCIP error details, ENS avatar URLs, and SIWE fixes: statement hardening (CR/LF/U+2028/U+2029 rejected, closing a quadratic-time DoS, [PR #5609](https://github.com/wevm/viem/pull/5609)), `createSiweMessage` no longer emits a `requestId` with a line break, and `validateSiweMessage` now assumes `https` when the scheme is omitted ([viem@2.58.4 release](https://github.com/wevm/viem/releases/tag/viem%402.58.4), [viem@2.58.3 release](https://github.com/wevm/viem/releases/tag/viem%402.58.3), [viem releases](https://github.com/wevm/viem/releases)). None of these touch `DuelResolved` verification; noted so the next bump does not have to re-derive them.
- **viem 2.58.0 `generateSiweNonce`** now uses `crypto.getRandomValues` ([viem@2.58.0 release](https://github.com/wevm/viem/releases/tag/viem%402.58.0)). Indirect — result verification does not mint SIWE nonces, but any future SIWE-adjacent verification flow should expect the stronger nonce source.
- **EIP-712 backport to 2.57.x**: `getTypesForEIP712Domain` now includes all domain fields present, backported as **2.57.19/2.57.20** (2026-11-15) — available without the 2.58 bump ([viem@2.57.20 release](https://github.com/wevm/viem/releases/tag/viem%402.57.20)). Only relevant if a result-adjacent flow signs typed data with a full EIP-712 domain.
- **2.58.0 memory/cache bounds**: `withCache` caches and the EIP-1559 network cache in `prepareTransactionRequest` were **bounded** — previously they grew by one entry per client ([viem@2.58.0 release](https://github.com/wevm/viem/releases/tag/viem%402.58.0)). A long-lived tab that opens many duel screens no longer accumulates an unbounded per-client cache entry.
- **2.58.0 `waitForTransactionReceipt`**: no longer starts polling when `timeout` fires during the first receipt lookup ([release](https://github.com/wevm/viem/releases/tag/viem%402.58.0)). Prevents a zombie poll loop per timed-out verification.
- **2.58.0 WebSocket client recovery**: WS/IPC clients keep reconnecting after a failed attempt and a client whose attempts ran out is dropped, so the next request opens a new socket ([release](https://github.com/wevm/viem/releases/tag/viem%402.58.0)). This is what makes a WS-transport `useWatchContractEvent` self-heal instead of going silent after one bad reconnect — the failure mode that forces the polling fallback.

### TanStack Query v5.102+ — Imperative Method Deprecation

TanStack Query v5.102 deprecated the old imperative `QueryClient` methods in favor of new typed variants ([query-core CHANGELOG v5.102.0](https://github.com/TanStack/query/blob/main/packages/query-core/CHANGELOG.md)):

| Old (deprecated) | New (recommended) | Impact on this skill |
|------------------|-------------------|---------------------|
| `queryClient.fetchQuery()` | `queryClient.query()` | Fully typed. Use when fetching `DuelResolved` history on `/verify` page |
| `queryClient.prefetchQuery()` | `queryClient.query(...)` + `.catch(noop)` | Deprecated too — prefetching duel history before navigation |
| `queryClient.fetchInfiniteQuery()` | `queryClient.infiniteQuery()` | Typed variant for paginated duel history |
| `queryClient.prefetchInfiniteQuery()` | `queryClient.infiniteQuery(...)` + `.catch(noop)` | Deprecated too |
| `queryClient.ensureQueryData()` | `queryClient.query({ ...options, staleTime: 'static' })` | Deprecated too |

Every one of them carries a `@deprecated` JSDoc that says "will be removed in the next major version" — verified in source, not inferred from changelog prose: [queryClient.ts `@deprecated` annotations](https://github.com/TanStack/query/blob/main/packages/query-core/src/queryClient.ts) (introduced by [query-core 5.102.0 — "add query and infiniteQuery methods, deprecate old imperative methods"](https://github.com/TanStack/query/blob/main/packages/query-core/CHANGELOG.md)). They still work in v5; new code uses `query()`/`infiniteQuery()`.

**`useQuery` has no `onSuccess`/`onError`/`onSettled` in v5** (the callbacks only exist on `useMutation`) ([v4→v5 migration guide](https://tanstack.com/query/latest/docs/framework/react/guides/migrating-to-v5)). Consequence for this skill: you **cannot** hang the `verified → finalized` transition or the mismatch alert off a query callback. Keep those transitions where they already are — in the wagmi `onLogs` handler and the `safeBlock` effect — and use `useEffect` on the query result if a query must drive UI state. Thousands of concurrent clients are unaffected: no callback means no per-observer side-effect queue to leak, which is why v5 removed it.

**v5.103 query-key filter fix** — fixed partial query-key filter overmatching where `invalidateQueries([key])` would also invalidate `[key, subkey]` queries ([query-core CHANGELOG v5.103.0](https://github.com/TanStack/query/blob/main/packages/query-core/CHANGELOG.md)). Relevant: `invalidateQueries(['duelHistory', duelId])` no longer accidentally invalidates `['duelHistory', duelId, 'events']` sub-queries.

**v5.105 → v5.108** (latest 5.108.4, [query-core dist-tags](https://registry.npmjs.org/-/package/@tanstack/query-core/dist-tags)): patches only — cancelled-retry/`isPaused` handling, static-query refetch after invalidation, `shallowEqualObjects` own-key comparison, streamed-query cancellation safety, explicit exports in 5.107.2. No breaking changes, nothing that changes the verification path ([query-core CHANGELOG](https://github.com/TanStack/query/blob/main/packages/query-core/CHANGELOG.md)).

**Project pin:** `@tanstack/react-query: ^5.107.1` — one minor behind latest (5.108.4), no breaking changes in between. Prefer `query()`/`infiniteQuery()` for new code; existing `fetchQuery`/`prefetchQuery` calls keep working until the next major.

---

## 1. Trust Model

```
WS notification  →  optimistic  (fast, ~0ms, backend-provided)
Pending tx       →  likely      (tx in mempool, ~1s pre-L2 / ~200ms post-L2)
DuelResolved log →  verified    (on-chain, ~6s pre-L2 / ~400ms post-L2)
'safe' blockTag  →  finalized   (~12s post-L2 hardfork — preferred over raw block counts)
```

> **Post-L2 (2026-05-12)**: block times drop to 100-200ms. Counting raw block confirmations
> (e.g. "3 blocks") produces sub-second windows that are not user-meaningful AND offer no
> security guarantee. Use viem `blockTag: 'safe' | 'finalized'` for the FINALIZED transition
> instead. See `on-chain-event-listener` skill for the full L2 finality model.

**Rules:**
- Show game animation on WS result (good UX)
- Show "You won X USDC" **only after** `DuelResolved` event confirmed
- Seed ALWAYS from on-chain event — NEVER from WS payload
- Backend is a "trusted facilitator" — if it lies, chain catches it
- Post-L2: gate fund-sensitive UI (withdraw enable, balance update) on `'safe'` blockTag, not raw block count

---

## 2. Verification State Machine

The production hook now implements `FINALIZED` (grv-04); only `TIMEOUT` remains delegated. The design:

```
        ┌──────────┐
        │ PENDING  │  (no result yet, watching for events)
        └────┬─────┘
             │ WS: duel_result arrives
             ▼
        ┌──────────────┐
        │  OPTIMISTIC  │  (show animation, winner from WS)
        └──────┬───────┘
               │ DuelResolved event received
        ┌──────▼───────┐
        │   VERIFIED   │  (show verified badge, seed from chain)
        └──────┬───────┘
               │ safe-head pass (getBlock blockTag safe, post-L2) — no raw block counts
        ┌──────▼───────┐
        │  FINALIZED   │  (balance updated, allow withdraw)
        └──────────────┘

        ┌──────────────┐
        │   MISMATCH   │  (WS winner ≠ chain winner — error tracking fatal)
        └──────────────┘

        ┌──────────────┐
        │   TIMEOUT    │  (no DuelResolved after ~30s — show cancelDuel CTA)
        └──────────────┘
```

**Current implementation:** `apps/web/src/duels/hooks/useDuelResultVerification.ts` — uses states `pending | optimistic | verified | finalized | mismatch` (`FINALIZED` implementado en grv-04; `TIMEOUT` sigue delegado al reaper).

---

## 3. Seed Interpretation Per Game Type

Tiebreaks do not exist. The on-chain `GameResolver` uses `_distinctPair(seed, options)`
for Dice (range 6) and HigherLower (range 100), which mathematically guarantees that both
players receive different values. The shared TypeScript `GamePluginRegistry` mirrors this
disjoint-pair construction (`packages/shared/src/types/game-plugin.ts`). Every VRF instant game resolver hardcodes `isTie: false` — the `GameResult.isTie` JSDoc states it is "set to `true` only for skill games (Chess) on draws" (`apps/web/src/games/types.ts`) — but each resolver guarantees it is always `false` at runtime.

Each game resolver delegates to the canonical registry and never computes a winner from
raw seed moduli. The truth is in the resolver source files — read them when you need
the exact algorithm:

| Game type | File | Key pattern |
|-----------|------|-------------|
| Coin Flip (0) | `apps/web/src/games/coin-flip/resolver.ts` | `registry.getAssignment(0, seed)` for faces; `registry.resolve(0, seed, p1, p2)` for winner |
| Dice (1) | `apps/web/src/games/dice/resolver.ts` | `registry.getAssignment(1, seed)` → distinct pair 0-5; `registry.resolve(1, seed, p1, p2)` → higher rolls, `isTie: false` |
| HigherLower (2) | `apps/web/src/games/higher-lower/resolver.ts` | `registry.getAssignment(2, seed)` → distinct pair 0-99; `registry.resolve(2, seed, p1, p2)` → higher value, `isTie: false` |

All three resolvers return `isTie: false` (hardcoded in the return object).
**Do not write tiebreak logic — there is nothing to break.**

**Production wiring:** the shipped dispatcher is `apps/web/src/duels/lib/interpret-seed.ts` — `interpretSeed({ seed, gameType, players })` delegates to each game plugin's `interpretResult` via `getGame(gameType)` (`coin-flip/`, `dice/`, `higher-lower/`, `rock-paper-scissors/`; plugin structure owned by `add-game` skill). Returns `{ ok: true, result }` or `{ ok: false, reason: 'unknown_game' | 'not_vrf_resolution' }` — never throws. The per-game math in the table above must stay in parity with `GameResolver.sol` (`@security PARITY: Each delegate MUST produce identical results to GameResolver.sol` in the dispatcher). Golden vectors in `interpret-seed.test.ts` pin expected outcomes for fixed seeds (v0=CARA, v1=dice-2vs1, v2=HL-29vs19, v5=RPS-Papel).

---

## 4. useDuelResultVerification Hook

The actual implementation lives at `apps/web/src/duels/hooks/useDuelResultVerification.ts`. Full reference pattern: [references/hook-implementation.md](references/hook-implementation.md).

### Current Implementation Summary

Full implementation at `apps/web/src/duels/hooks/useDuelResultVerification.ts`.
The hook exposes a discriminated union state (`pending | optimistic | verified | finalized | mismatch`) where the `verifiedResult` payload is carried inside `verified`, `finalized`, and `mismatch` variants, making impossible states unrepresentable. State machine resets only on `duelId` change.

### Key implementation details:
- `useWatchContractEvent` with `enabled: !!VAULT_ADDRESS && !!duelId` — disabled when no active duel
- Log scanning and WS-vs-chain cross-validation are extracted into the pure function `extractAndVerifyDuelLog` (`apps/web/src/duels/lib/duel-log-verifier.ts`): exact `duelId` bigint match, `.toLowerCase()` winner comparison, skip-not-throw with structured `onSkip` reasons (`missing-args`, `partial-decode`, `unrelated-duel`) surfaced as JSON `console.error` (`action: 'duel_result_skip'`, GGA security-logging rule)
- **Absorbing terminal states:** a `useRef` guard makes `verified`/`finalized`/`mismatch` monotonic — late `onLogs` replays (StrictMode double-invoke, WS reconnect, reorg) cannot silently downgrade a `mismatch` back to `verified`. State machine resets only on `duelId` change
- Error tracking on mismatch is a **required pattern not yet wired** — the hook only sets the `mismatch` state; see §8 and rule `game-result-verification/mismatch-alert`
- `markOptimistic()` is monotonic: effective only from `pending`
- `FINALIZED` is implemented (grv-04): the event's `blockNumber` is compared against the safe head read by `getBlock({ blockTag: 'safe' })` with a 2s `refetchInterval` (`useDuelResultVerification.ts:168-176`; `getBlockNumber` does not take a `blockTag` in its parameters type, hence `getBlock`). Rule `game-result-verification/safe-blocktag` (`warn`) is satisfied at that call site. Same hazard as raw block counts: on 100–200ms blocks a "few more blocks" window is not a security boundary.
- sessionStorage persistence + restore with 60s TTL (grv-03), cleaned up on `verified`/`mismatch`/`finalized`
- `chainId` passed to `useWatchContractEvent` for correct chain targeting

### useWatchContractEvent Options (Wagmi v3 — same API as v2)

The hook supports these options — critical for Ronin:

| Option | Type | Default | CryptoDuels Use |
|--------|------|---------|-----------------|
| `address` | `Address` | required | `VAULT_ADDRESS` |
| `abi` | `Abi` | required | `vaultAbi` |
| `eventName` | `string` | required | `"DuelResolved"` |
| `enabled` | `boolean` | `true` | `!!VAULT_ADDRESS && !!duelId` |
| `chainId` | `number` | connected | `CHAIN_ID` (2020 or 202601) |
| `onLogs` | `(logs, prevLogs) => void` | required | Process and cross-validate |
| `onError` | `(error) => void` | - | Log errors to error tracking, trigger polling fallback |
| `poll` | `boolean` | WS: false, HTTP: true | Force `true` if Ronin WS unreliable |
| `pollingInterval` | `number` | config default | Pre-L2: `4_000` (4s). Post-L2 (2026-05-12): omit and inherit client default — Ronin block ~150ms makes 4s polling miss windows. If overriding, use `500-1000` |
| `strict` | `boolean` | `false` | `true` — reject logs that don't match ABI |
| `syncConnectedChain` | `boolean` | config default | `false` — we pin `chainId` explicitly |
| `batch` | `boolean` | `true` | Keep `true` — onLogs receives an array; iterate to find matching `duelId` |

**IMPORTANT:** Do NOT wrap `onLogs` in `useCallback` — React Compiler handles memoization. Manual `useCallback`/`useMemo` is banned in this project.

> **React 19.2+**: `useEffectEvent` is available for stable event handlers. Use it when `onLogs` captures outer state that the compiler cannot track — it replaces the `useCallback + useEffect` pattern for event listeners. Example: `const onLogsRef = useEffectEvent((logs) => { ... })` passed directly to `useWatchContractEvent`.

### Polling Fallback Behavior (viem internals)

`useWatchContractEvent` delegates to viem's `watchContractEvent` which:
1. Tries `eth_newFilter` + `eth_getFilterChanges` (filter-based polling)
2. If RPC doesn't support filters → falls back to `eth_getLogs` per block range
3. Ronin RPC may not support `eth_newFilter` — test on Saigon first
4. Even on WebSocket transport, viem uses filter polling by default — NOT `eth_subscribe`

**Known issue:** `useWatchContractEvent` can silently miss events when combined with other watched hooks (wagmi#3883). If events are missed, implement manual polling fallback (see section 6.1).

---

## 5. Verification UI Component

Full `DuelResultVerifier` TSX component: [references/hook-implementation.md](references/hook-implementation.md).

Key rules:
- Show prize amount ONLY from the chain `verifiedResult` (`state.kind` is `verified`, `finalized`, or `mismatch` — on mismatch the on-chain amount prevails) — never from WS alone
- `role="status" aria-live="polite"` on wrapper — screen reader announces updates
- `role="alert"` on mismatch and timeout states — urgent announcement
- Gate withdraw CTA on timeout with `onCancelDuel` callback

---

## 6. Race Condition Handling

```
Scenario A (normal):  WS arrives → markOptimistic() → DuelResolved event → verified
Scenario B (event first): DuelResolved arrives before WS → hook still verifies from chain alone
Scenario C (WS only): WS arrives, event never comes → timeout after 30s → show cancelDuel CTA
Scenario D (no WS): DuelResolved arrives, WS was lost → hook sets verified from chain data
```

**Implementation pattern for scenario B** — the `useDuelOnChainResolver` hook provides a polling fallback that reads the `DuelResolved` event directly from-chain independent of WS. See [references/hook-implementation.md](references/hook-implementation.md) under "Race Condition: Event Arrives Before WS".

### 6.1 Manual Polling Fallback (after 10s)

`useWatchContractEvent` can silently miss events when combined with other watched hooks
([wagmi#3883](https://github.com/wevm/wagmi/issues/3883)). Add a 10s safety net using
`getContractEvents` (ABI-typed wrapper around `eth_getLogs`) — code in
[references/hook-implementation.md §4](references/hook-implementation.md).

### 6.2 React 19 Suspense — Not Applicable

`useWatchContractEvent` is a side-effect subscription, not a data-fetching hook. It does NOT
suspend (unlike `useReadContract` with `query.suspense: true`). Wrapping the verifier in a
`<Suspense>` boundary will NOT pause render until an event arrives.

**Pattern**: render the component eagerly; conditionally render result UI based on `state`.
For initial historical lookup (e.g. `/verify` page), use `useReadContract` or a Server
Component with `getContractEvents` — those CAN integrate with Suspense.

---

## 7. DuelResolved Event ABI Reference

Event ABI is defined in `apps/web/src/contracts/vault-abi.ts`. Use viem `getContractEvents` or `useWatchContractEvent` with the `vaultAbi` export to read `DuelResolved` events.

---

## 8. Security Considerations

- **Fund safety:** Nunca confiar solo en WS para resultados. Siempre verificar on-chain antes de distribuir premios.
- **VRF manipulation:** El seed viene de Chainlink VRF, no se puede predecir. No hay forma de manipular el resultado.
- **Race conditions:** WS notification puede llegar antes que on-chain. El hook maneja pending/optimistic states.

---

## 9. Common Pitfalls

- Usar `<Suspense>` para verificar on-chain → usar `useWatchContractEvent` (React-friendly, auto-cleanup)
- Comparar `logIndex` con `bigint` → viem 2.57+ retorna `number`, y el proyecto ya está pinchado en `2.57.16` (exacto): el cambio es presente, no futuro
- Escribir a mano un bucle de `getLogs` troceado a 200 bloques → viem 2.57.18+ tiene `blockRange`/`iterateLogs`, que además parten las páginas que el RPC rechaza
- Colgar la transición a `finalized` o el alert de mismatch de un `onSuccess` de `useQuery` → no existe en TanStack Query v5
- No verificar `DuelResolved` on-chain antes de mostrar ganador → riesgo de fraudes
- Ignorar el caso `TIMEOUT` → duel cancelled, no winner
- No manejar reorgs → si el bloque se reorguea, el evento se pierde temporalmente

