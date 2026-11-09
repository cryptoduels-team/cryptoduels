# Security audit fixes 2026-11 — 5 findings of the source-only audit (commit da19dae)

Branch: `fix/security-audit-2026-11`. Source: audit memory obs 6640. Route: 4 writers in parallel,
disjoint surfaces, TDD (RED → GREEN → break-to-prove) per fix. Gate: `pnpm ci:local` by the parent.

## Specs

**S1 — VRF coordinator guard must run on mainnet.**
Verbatim: «Arreglo: leer vault.vrfCoordinator() y compararlo con el destino de fulfillPending(), sin
condición de testnet.» Effective fulfill target = `testnetVrfAddress || vrfAddress` (mainnet uses
`VRF_ADDRESS`; `viem-randomness-adapter.ts:45` currently reads `testnetVrfAddress` only). Boot check
must throw on mismatch in every environment; the periodic watch must start in every environment.

**S2 — Operator secrets must not reach every turbo task.**
Verbatim: «Arreglo: mover ambas a los env: [...] de las tareas concretas del worker.»
`OPERATOR_PRIVATE_KEY` and `INTERNAL_RATE_LIMIT_SECRET` leave `globalPassThroughEnv` and appear only
on the tasks that need them, as task-level `passThroughEnv` (not `env`: secrets must not be hashed
into cache keys). Every turbo task that currently receives them and needs them keeps receiving them —
proved with `turbo run <task> --dry=json`, not assumed.

**S3 — Gas floor must never exceed the fee cap.**
Verbatim: «Arreglo: tras aplicar el piso, garantizar maxFeePerGas >= maxPriorityFeePerGas +
GAS_FLOOR_PRIORITY_FEE.» Holds for every input, including the low-base-fee Ronin L2 case
(baseFee ≈ 1 gwei, estimated maxFee ≈ 3 gwei) and after the 200 gwei cap.

**S4 — Bot env vars validate format.**
Verbatim: «OPERATOR_PRIVATE_KEY exige ^0x[0-9a-fA-F]{64}$, VAULT_ADDRESS exige ^0x[0-9a-fA-F]{40}$…
pero BOT_PRIVATE_KEY y BOT_ADDRESS son z.string() pelado.» Empty string stays legal (bot disabled);
a non-empty value must match the same shape as its operator counterpart.

**S5 — Trusted Types default policy must not pass HTML through.**
Verbatim: «createHTML: (input) => input no sanitiza nada … el día que alguien meta un sink DOM con
datos de usuario, la capa no protege.» Fail-closed: the default `createHTML` must not return
untrusted input unchanged. `createScriptURL` stays pass-through (required by Turbopack chunk loading,
see the file's own comment).

## Tasks

| ID | Spec | Route | Surface | Commit |
| --- | --- | --- | --- | --- |
| T1 | S1 | worker A | `apps/worker/src/duels/vrf-coordinator-guard.ts` (+ its tests, `config/rpc-guards.ts`) | `ab01caa4` |
| T2 | S2 | worker B | `turbo.json` | `2be3f856` |
| T3 | S3 | worker C | `apps/worker/src/operator/effect-operator-resilience.ts` (+ its tests) | `0d85211f` |
| T4 | S4 | worker D | `packages/shared/src/env/env-schema.ts` (+ its tests) | `20526f26` |
| T5 | S5 | worker D | `apps/web/src/shared/lib/trusted-types.ts` (+ its tests) | `814eee8a` |
| T6 | all | parent | gate `pnpm ci:local` 11 PASS / 0 FAIL (slither SKIP, pre-existing) | this commit |

## Log

**L1 (director, verbatim)** — "procede con: Lo que sí deberías arreglar … 1. En mainnet no se vigila
que el VRF coincida … 2. La clave del operador se pasa a todos los procesos del monorepo … 3. El piso
de gas puede quedar por encima del techo … 4. Dos variables de entorno del bot no validan formato …
5. Trusted Types tiene una política no-op como política por defecto … Aplica mejores prácticas y
estándares de 2026". (Full text in the session transcript; each «Arreglo:» line is quoted in Specs.)

**L2 (parent, evidence)** — `viem-randomness-adapter.ts:45` uses `cfg.testnetVrfAddress` as the
fulfill target and `vrf-fee-estimator.ts:107` uses `cfg.vrfAddress`; the guard reads only
`testnetVrfAddress`. Memory obs 6330: `vault.vrfCoordinator()` is the only source of truth for the
coordinator, never the docs — hence the guard's expected value is the *effective* target.

**L3 (parent, decisions)** — (a) T1 first attempt kept three overlapping fields (`expectedCoordinator`
+ two legacy fallbacks) and deleted two why-comments from the watch: reduced to a single
`expectedCoordinator` and the comments restored. (b) T2 attempt added four tasks that did not exist
(`test:e2e:integration*`): removed, and `test:bdd` added instead because it boots the worker.
(c) T3 dead branch removed: priority is already capped at 100 gwei, so it can never exceed the
200 gwei maxFee cap. (d) Open risk to confirm before deploying: T1 turns a mainnet mismatch into a
refused start (fail-fast) instead of running degraded — intended, but it changes the failure mode.
