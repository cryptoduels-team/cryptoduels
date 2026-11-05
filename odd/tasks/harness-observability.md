# Harness observability, secret-read gap, and pre-commit friction

Three independent units from the 2026 hooks research. Each is authorized.

## Specs

S1. **Gate instrumentation.** Every gate that runs in `pre-commit`/`pre-push` records whether it
    ran, passed, was skipped (and why), or found something. The record is append-only and local.
    A command reports, per gate: invocations, findings, skips, and the last time it fired.
    A gate that has never fired must be visible as such, not silently green.

S2. **Secret-path reads via bash.** A bash command that reads a secret path (`.env`, `.env.*`,
    `.ssh/`, `secrets/`, `.aws/credentials`, `*.pem`, `*.key`) is blocked by `hooks-guard`,
    not only by the `read` tool's deny-list. `cat .env` must block. Reading a template
    (`.env.example`) stays allowed, and documentation paths stay allowed.

S3. **pre-commit wall time.** The gates run concurrently where they have no ordering
    dependency. Output stays attributable to its gate, a failing gate still blocks, and the
    total wall time is measurably below the sequential baseline.

## Tasks

| ID | Spec | Route | Commit |
|---|---|---|---|
| T1 | S1 | inline | gate ledger + `pnpm gates:report` |
| T2 | S2 | inline | `cat .env` bloqueado, plantillas exentas |
| T3 | S3 | inline | `gate_batch_*`, 3222→1995 ms |

## Log

L1 (verbatim): "procede con  1. Medir qué gates disparan — instrumentar los ~20 y sacar la tasa real de hallazgos. Es lo único que convierte tenemos 20 gates en tenemos 20 gates que funcionan. 2. Cerrar la brecha de cat .env en Layer 2. 3. Paralelizar pre-commit — no por seguridad, por fricción. . Aplica mejores prácticas y estándares de 2026"
