# Finding Gate Evaluation (Judging)

Every deduplicated finding passes four sequential gates. Fail any → REJECTED or DEMOTED.

## Gate 1 — Refutation

Construct strongest argument finding is wrong. Find the guard that kills the attack.

- **Concrete refutation** (specific guard blocks exact step) → **REJECTED**
- **Speculative refutation** ("probably wouldn't happen") → **clears**

## Gate 2 — Reachability

Prove vulnerable state exists in live/deployed system.

- **Structurally impossible** → **REJECTED**
- **Requires privileged actions** → **DEMOTE**
- **Achievable through normal usage** → **clears**

## Gate 3 — Trigger

Prove unprivileged actor can execute profitably.

- **Only trusted role** → **DEMOTE**
- **Costs exceed extraction** → **REJECTED**
- **Unprivileged + profitable** → **clears**

## Gate 4 — Impact

Prove material harm to identifiable victim.

- **Self-harm only** → **REJECTED**
- **Dust-level, non-compounding** → **DEMOTE**
- **Material loss** → **CONFIRMED**

## Severity Adjustment

After gates clear, adjust down if:
- Specific timing required: **-1 level**
- Non-trivial capital (>$100K): **-1 level**
- Impact bounded: **-1 level**
