# Tech debt 2026-11 — property suite green + dead worker env schema

Branch: `fix/tech-debt-2026-11` (from `main` at `1caa6126`); T1-T4 merged as **`676cc6d3`** (PR #1643).
T5-T7 continue on `fix/vrf-adapter-guard` (from `676cc6d3`).
Origin: the residuals recorded at the end of the enterprise review and the Judgment Day of PR #1642
(memory obs 6642/6643/6645/6646). No mainnet deploy is planned for now, per the director.

## Specs

**S1 — The property suite must be green.**
Verbatim: «los 21 fallos de test:property». Measured at `1caa6126`: `pnpm --filter worker test:property`
→ `Tests 21 failed | 134 passed (155)` over 6 files (`creator.property`, `duel-reaper.property`,
`duel-reaper-settle-rule.property`, `ws/heartbeat.property`, `ws/saga/create-duel-saga.property`,
`ws/saga/create-duel-saga.resilience.property`). Zero failures at the end; every remaining test must be
able to fail (T12), and no production behaviour may be changed just to make an assertion pass.

**S2 — Root causes are named, not patched.** Observed causes, to confirm or correct during the work:
(a) `vi.mock('../logger.js')` / `vi.mock('../../logger.js')` return only `{ logger }` while production
modules now import `WideEvent` from the same module → "No WideEvent export is defined on the mock".
Repo norm T1 forbids mocking our own logger; the substitute is the real module plus a captured sink, and
T2 forbids call-shape assertions as the only subject, so logger-call assertions go with the mock.
(b) `creator.executeFallback is not a function` in the reaper fakes (API drifted).
(c) `ws.close is not a function` in the heartbeat fake socket.
(d) `reconcile:unexpected_status` where the settle-rule invariants expect the resolution path (fake vault
status drift).

**S3 — The dead worker env schema is gone.**
Verbatim: «el workerEnvSchema sin consumidor (borrarlo o conectarlo)». Decision: **delete**. The worker
has its own live schema in `apps/worker/src/config/env-schema.ts` (imported by `env-validator.ts`), and
`workerEnvSchema` / `loadWorkerEnv` / `WorkerEnv` in `packages/shared/src/env/env-schema.ts` are used only
by that file's own test. `webEnvSchema`, `loadWebEnv`, `WebEnv` stay (real consumers:
`apps/web/src/config/env.server.ts`, `apps/web/scripts/check-env.ts`). Deleting is preferred over wiring
because two schemas for one env is the trap that produced this debt.

**S4 — The gate runs what it claims to run.**
Verbatim: «Ninguno es regresión de este cambio» (the reason a red suite went unnoticed). `pnpm ci:local`
must execute the property suite so this cannot rot silently again. The stage's own test
(`scripts/ci-local.test.mjs`) must agree with the new stage list — it drives synthetic stage lists, so
it needed no edit and still passes 16/16.

**S5 — The adapter stops pretending it has a coordinator.**
Verbatim: «`viem-randomness-adapter.ts:45` usa solo `testnetVrfAddress` (inofensivo con el QA flag)» and
«Procede con lo recomendado». `fulfillPending()` must reject with a message naming
`TESTNET_VRF_ADDRESS` when that value is empty, and must not touch the nonce queue, simulate or write.
The refusal lives in the call, not the constructor: `bootstrap.ts:134` builds the adapter in every
environment with the field empty on mainnet. The address is validated with `getAddress`, never cast.

**S6 — The fail-fast boot has a playbook.**
Verbatim: «añadiría `VRF_COORDINATOR_MISMATCH` al índice de runbooks». A runbook exists that separates
the two symptoms (boot refused vs signature paused), says which side may be wrong (the vault's
coordinator or our constant), and states that a paused signature never resumes by itself. It is
registered in `docs/runbooks/README.md` and `docs/README.md`.

## Tasks
| ID | Spec | Route | Surface | Commit |
| --- | --- | --- | --- | --- |
| T1 | S1, S2 | worker A | the 6 `*.property.test.ts` files (+ `vitest.property.config.ts` only if unavoidable) | `48a220fb` |
| T2 | S3 | worker B | `packages/shared/src/env/env-schema.ts` + its test | `2e04a127` |
| T3 | S4 | parent | `scripts/ci-local.mjs` (+ `scripts/ci-local.test.mjs` verified, unchanged) | `5e7e3b32` |
| T4 | all | parent | `pnpm --filter worker test:property` 155/155, `pnpm ci:local` 13 stages 12 PASS / 0 FAIL / 1 SKIP | `43e85922` |
| T5 | S5 | parent | `apps/worker/src/duels/adapters/viem-randomness-adapter.ts` (+ test) | `55e91d94` |
| T6 | S6 | parent | `docs/runbooks/vrf-coordinator-mismatch.md` + both indexes | `436f7a83` |
| T7 | S1-S6 review | parent | completion of the two residuals | this commit |

## Log

**L1 (director, verbatim)** — "merge del PR, luego procede con 2. Deuda registrada, fuera de este PR: los 21
fallos de test:property y el workerEnvSchema sin consumidor (borrarlo o conectarlo). Ninguno es regresión de
este cambio. No vamos a desplegar a mainnet por ahora."

**L2 (parent, evidence)** — `workerEnvSchema`/`loadWorkerEnv`/`WorkerEnv` appear only in
`packages/shared/src/env/env-schema.ts` and its own test (rg over apps + packages). The worker's boot gate is
`apps/worker/src/config/env-validator.ts` → `./env-schema.js` (`apps/worker/src/config/env-schema.ts`, 221
lines). `ci:local` had no property stage: type-check, lint, layers, redis-keyspace, web-tests, worker-tests,
bundle-gate, coverage, contracts, forge, slither, subgraph.

**L3 (parent, evidence)** — root causes confirmed by running the files: `logger.ts` now exports
`WideEvent` (class, line 202) so the partial `vi.mock` factories threw during module evaluation;
`DuelCreator.emergencyCancel` is `return this.vault.emergencyCancel(duelId)` (creator.ts:351-353), so
the "exactly 3 retries" expectation was stale; the reaper fakes were missing `executeFallback` and
returned ACTIVE where the resolve path needs RESOLVED. Two fixes the parent applied on top of the
workers: `fields: e.fields ?? {}` (type-check caught `Record<string,unknown> | undefined`), and the
duplicated resolved-path stubbing collapsed into `stubResolvedPath` after the staged token-size gate
refused a 20,430-byte file (now 19,622).

**L4 (parent, R3 review)** — the enterprise review added three things this document did not
specify, all in `a8f7783d`: `passWithNoTests: false` in `vitest.property.config.ts` (a collection
finding zero tests must fail, not report PASS), the contracts fallback buffer split in
`scripts/ci-local.mjs` (its output no longer interleaves with the failed attempt in the same stage
slot), and the last two `vi.mock('../logger.js')` in property tests (`delivery-manager`, `siwe`)
removed — the same T1 violation this task started with. R3 fixed three more in `eb9574ad`
(`advanceTimersByTimeAsync`, and the two stale claims in this document).

**L5 (director, verbatim)** — "Procede con lo recomendado. Al terminar, revisa el odd-task por si falta
algo". The recommendation was: close deuda 1 (the cast at the adapter) and register
`VRF_COORDINATOR_MISMATCH` in the runbook index; leave the mainnet fail-fast untouched until there is
a vault to point it at.

**L6 (parent, investigation before T5)** — two facts that changed the shape of the fix:
1. `bootstrap.ts:134` builds `ViemRandomnessAdapter` in **every** environment, passing the whole
   config. On mainnet `testnetVrfAddress` is `''`, so validating the address in the constructor would
   have broken mainnet boot. The refusal therefore lives in `fulfillPending`, before the nonce is
   taken, and `getAddress` replaces the cast.
2. `packages/shared/src/constants/addresses.ts:29-36` still has `vault: undefined` for mainnet
   ("Pending: set after CryptoDuelsVault deploy") and `VAULT_ADDRESS` is required at boot, so the
   fail-fast **cannot** trigger in mainnet today. Nothing to decide until a mainnet vault exists; the
   hot-drift path already degrades instead of aborting (`pauseController.pause`,
   `rpc-guards.ts:95`).
