# Threat Model — CryptoDuels Platform

Modeled: 2026-08-31 · Method: STRIDE over six trust boundaries · Template:
`docs/templates/threat-model.md` · Advisory document — gaps are tracked as
checklist rows/issues; this file never gates a pipeline.
Derived scaffolding from alfred-dev v0.7.0 (MIT) — see docs/NOTICE-alfred-dev.md.

## Assets

| Asset | Value | Where it lives | CIA need |
|---|---|---|---|
| User USDC (deposits, escrows, fees) | real money | `contracts/contracts/CryptoDuelsVault.sol` | C·I·A |
| Player private keys | full custody | user wallet only — never server-side | C·I |
| SIWE identity (address, session; Waypoint social-login JWT) | personal data (RGPD) | `apps/worker/src/auth/`, Redis session keys | C·I |
| Duel state | game correctness | worker memory + Redis queues | I·A |
| Operator hot wallet | gas for resolutions | `apps/worker/src/operator/` signer | C·I·A |
| VRF integrity | provable fairness | `GameResolver` + Chainlink VRF coordinator | I |
| Platform reputation | user trust | everything | I·A |

## Trust boundaries and STRIDE

### B1 · Browser ↔ Next.js (HTTP, RSC payloads)

| Category | Threat | Mitigation |
|---|---|---|
| Spoofing | stolen/forged session | SIWE signature verified server-side per connection (`apps/worker/src/auth/siwe.ts`: nonce, domain, chainId, URI, expiration; EOA + EIP-1271); Waypoint JWT path validated separately (`auth/waypoint.ts`) |
| Tampering | injected HTML/script via RSC or free text | CSP with per-request nonce (`apps/web/proxy.ts`); Zod validation with sanitization at every input boundary |
| Repudiation | false "I never deposited" claim | `Deposited`/`Withdrawn` on-chain events are the ground truth; structured JSON logs with correlationId |
| Information disclosure | token leakage via bundle/XSS | no secrets in client env; secrets-guard + output-secrets-scanner hooks keep keys out of code and logs |
| Denial of service | request flooding | Next.js rate limiting protection (`nextjs-rate-limiting-protection` skill), Vercel edge in front |
| Elevation | privilege via client state | server-authoritative model — client never decides money outcomes |

### B2 · Browser ↔ worker WebSocket

| Category | Threat | Mitigation |
|---|---|---|
| Spoofing | connect as another player | first-message SIWE signature verified server-side before any handler; sessions keyed by address |
| Tampering | forged WS messages | Zod discriminated-union message schemas validated per message |
| Repudiation | deniable queue/cancel actions | correlationId on every command, structured logs for duel create/resolve |
| Information disclosure | reading others' duel data | per-session subscription; player sees only own duels |
| DoS | message flood, join/leave thrash | per-connection token-bucket `apps/worker/src/ws/rate-limiter.ts`; queue caps; disconnect grace period |
| Elevation | unauthed matchmaking ops | auth state machine gates every command handler |
| Tampering (CSWSH) | cross-site WebSocket hijacking | strict origin allow-list `apps/worker/src/auth/origin-validator.ts` |

### B3 · Worker ↔ Redis

| Category | Threat | Mitigation |
|---|---|---|
| Tampering | split-brain double-match across instances | atomic Lua pair-extraction (`redis-queue-lua.ts`) + per-player mutex (SETNX) + on-chain `inDuel` re-check |
| DoS | outage → inconsistent state | fail-closed policy (ADR-0008 `docs/adr/0008-redis-fail-closed.md`): matchmaking pauses, no in-memory fallback |
| Information disclosure | leaked sessions | internal-network only, no plaintext secrets stored; session records carry the wallet address, not profile data |
| Spoofing | cross-instance message trust | instance-aware pub/sub self-filtering, fail-closed on pub/sub loss |

### B4 · Worker ↔ Ronin RPC + operator wallet

| Category | Threat | Mitigation |
|---|---|---|
| Elevation | operator key theft → fund-adjacent writes | volume cap 100 tx/h (`operator/volume-cap.ts`), serialized nonce queue (`nonce-queue.ts`), balance thresholds HEALTHY≥5/CRITICAL<1/EMERGENCY<0.1 RON (`balance-monitor.ts`), key rotation runbook (`operator-wallet-management` skill) |
| Tampering | RPC response manipulation / reorg | event confirmation via on-chain reads; checkpointed `getLogs` backfill with reorg handling (`events/listener-recovery-strategy`) |
| DoS | RPC rate limits stall the platform | circuit breaker (`infra/circuit-breaker.ts`), retry/backoff, endpoint failover |
| Repudiation | "backend paid wrong winner" | operator never resolves VRF games — only `createDuel`, cancel, and observation; resolution is on-chain |
| Tampering | stuck/reverted tx | RBF bumping, 10% per EIP-1559 with hard caps (`operator/rbf.ts`) |

### B5 · User wallet ↔ contracts

| Category | Threat | Mitigation |
|---|---|---|
| Tampering | unlimited-allowance drain via front-run | exact-amount approve flows, never unlimited (skill `usdc-erc20-approval-flows`); CCIP-bridged USDC has no permit path |
| Info disclosure | over-collection | deposit needs address only; no name/email anywhere |
| DoS | griefing via duel spam | `inDuel` lock (one active duel per player), entry-fee economics, tier limits |
| Elevation | admin key abuse | owner is Gnosis Safe multisig; fee wallets immutable post-`initialize()`; `pause()` can never block `withdraw()`/`cancelDuel()` |
| Repudiation | disputed outcome | VRF seed on-chain, `DuelResolved` event, seed reproducible via game plugins |

### B6 · Frontend ↔ on-chain events (result verification)

| Category | Threat | Mitigation |
|---|---|---|
| Tampering | lying WS result vs chain | `game-result-verification` path: WS notification is optimistic, `DuelResolved` on-chain is authoritative; mismatch → verified-mismatch state |
| Spoofing | fake RPC endpoint | pinned chainId 2020 (mainnet) / 202601 (Saigon) addresses per `contracts/AGENTS.md` |
| DoS | result never arrives | polling fallback in verification hook; player can always read chain directly |

## Invariants tying it together (`docs/SECURITY.md`)

`INV-Accounting` (no fund leakage), `INV-InDuel`, `INV-VRFIdempotency` (late/
duplicate callbacks are silent no-ops), `INV-FeeExactness` (floor division,
remainder to winner — never lost). Covered by Hardhat + Foundry invariant
suites; nightly property tests in `.github/workflows/property-tests.yml`.

## Known gaps

| # | Gap | Severity | Owner | Target |
|---|---|---|---|---|
| G1 | Skill-game resolution is trusted-worker (post-MVP dispute flow not implemented) | high (pre-MVP only) | product | before skill-game launch |
| G2 | External audit of `CryptoDuelsVault`/`GameResolver` not yet commissioned | high | owner | pre-mainnet (checklist F-group) |
| G3 | Playbook execution never yet rehearsed end-to-end against live Saigon outage | medium | ops | first drill — see `docs/runbooks/` |
| G4 | CCIP-bridged USDC depeg/bridge-exploit exposure mitigated only by pause + tier monitoring | medium | owner | monitor; document TVL cap response |

## Review

- Next review on: contract change, new game type, new external integration,
  or quarterly — whichever first.
