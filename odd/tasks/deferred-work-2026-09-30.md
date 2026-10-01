# Deferred work — verify-reports follow-ups (2026-09-30)

Origin: `docs/verify-resolution-2026-09-30.md` (the "trabajo pendiente real" section).
The resolution branch itself is delivered: PR #1361 merged as `46e3fb83`.

Rules for this feature: one work-unit commit per task on a feature branch, tests next to
the behaviour, 2026 standards with official documentation cited per item. A task is
checked off only after its outcome and checks were observed.

## Wave 1 — worker/web, no external provider (highest value, no vendor decision)

- [x] W1.1 **Idempotency by `requestId`** — `apps/worker/src/ws/schemas.ts` accepts any
  `z.string().min(1).max(64)`; no dedup. Acceptance: a repeated `requestId` inside the
  replay window does not execute the command twice; the duplicate gets the original
  outcome (or an explicit `DUPLICATE_REQUEST_ID` 4xxx code, which already exists in
  `ERROR_CODE_MAP`); replay window is a documented config value; unit + property test.
- [ ] W1.2 **Opaque cursors in pagination** — the history/API layer paginates by page
  number. Acceptance: cursor is opaque (signed/encoded keyset, not an offset the client
  can forge), stable under inserts, bounded by a max page size; UI keeps working; no
  base64-of-offset obfuscation.
- [ ] W1.3 **Signature redaction in logs** — `apps/worker/src/logger.ts` has no redaction
  path. Acceptance: signature-like fields (`signature`, `sig`, `message`, `authorization`,
  private keys) are redacted at the logger boundary, not at call sites; a test proves a
  nested/array payload cannot leak a signature.
- [ ] W1.4 **Structured wide events** — `WideEvent` exists in `apps/worker/src/logger.ts`
  but is unused (`case mismatch`). Acceptance: the canonical log line is emitted once per
  unit of work with the correlation id, and at least the WS message path and the duel
  saga adopt it; documented field set.
- [ ] W1.5 **Explicit duel state machine** — `WAITING→MATCHED→ACTIVE→RESOLVED` is
  implicit in `apps/worker/src/ws/` and `duels/`. Acceptance: transitions are declared in
  one typed table with guards; invalid transitions throw a typed error instead of being
  silently ignored; the existing `DuelStatus` on-chain values stay the source of truth;
  the reaper and reconcile paths drive the machine instead of writing state directly.

## Wave 2 — infrastructure and contracts

- [ ] W2.1 **npm install-scripts policy** — no `ignore-scripts`/`onlyBuiltDependencies`
  policy is declared. Acceptance: the policy is explicit in `pnpm-workspace.yaml` (and/or
  `.npmrc`), the allowlist contains only packages that genuinely need build scripts, and
  `pnpm install --frozen-lockfile` stays green in CI.
- [ ] W2.2 **Railway IaC** — `.railway/railway.ts` exists but no
  `infrastructure`/`railway.ts` IaC drift control. Acceptance: the deploy shape
  (draining, restart policy, healthcheck, watch patterns) is versioned and verifiable, with
  the drift check wired where the other hooks live.
- [ ] W2.3 **Foundry transient storage** — no `transient_storage` usage in the Foundry
  suite. Acceptance: at least the reentrancy-guard-style invariants use EIP-1153 transient
  storage where it is correct, with an invariant test proving no cross-transaction residue.

## Wave 3 — dependencies and product (needs a decision first)

- [ ] W3.1 **Structured logger dependency** (pino or equivalent) — requires the
  dependency-admission flow (ADR + `docs/dependencies.md` row) per `evaluate-dependency`.
- [ ] W3.2 **Mismatch alerting with an error tracker** — **DEFERRED by decision
  (2026-10-01)**: no provider for now; the mismatch state stays observable through the
  structured logs emitted by W1.4. Re-open when a provider decision exists.
- [ ] W3.3 **Unused GSAP APIs** — `SplitText`, `Flip`, `ScrollSmoother`, `Observer`,
  `gsap.utils.*` are documented but not used. Landing-only scope; needs a decision about
  which animations are actually wanted.

## Decisions taken (2026-10-01, director)

- **Order**: Wave 1 in full, then Wave 2, then Wave 3.
- **W3.1 logger**: adopt pino as a dependency, through the dependency-admission flow
  (`evaluate-dependency`) plus an ADR under `docs/adr/`, before touching the logger.
- **W3.2 mismatch alerting**: deferred for now — keep the mismatch state observable via
  structured logs and decide the provider later (no vendor account is being opened).
- **W3.3 GSAP**: in scope, landing only — `SplitText` for the hero and `ScrollSmoother` for
  the landing scrolltelling.

## Evidence log

| Task | Commit | Checks |
| ---- | ------ | ------ |
| W1.1 | `bd2e967b` | `tsc --noEmit`: 0 errors; `npx vitest run src/ws src/config.branches.test.ts` (exclude stryker-tmp + apps/web/ws): 80 test files, 703 tests (touched files re-run: 69 passed); `npx biome check --write`: clean. Sources: Redis Docs — redis.io/docs/latest/commands/set/ (SET NX/PX atomic since 2.6.12; SETNX deprecated); RFC Editor — RFC 9562, May 2024, obsoletes RFC 4122 (UUIDv7 recommended id shape). |
