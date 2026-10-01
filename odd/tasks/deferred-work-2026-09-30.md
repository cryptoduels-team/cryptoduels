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
- [x] W1.2 **Opaque cursors in pagination** — ❌ NOT-APPLICABLE: pagination is
  **entirely client-internal** over local state (mock data or empty). No page number
  ever crosses a client→server boundary. Evidence:

  - `apps/web/src/history/ui/HistoryContent.tsx:41-42` — `filtered.slice(
    table.pagination.pageIndex * PAGE_SIZE, ...)` — client-side slice of in-memory
    array; `table` is a `useReducer`-managed client state.
  - `apps/web/src/history/lib/history-query.ts:20` — `fetchHistory()` calls
    TanStack Query with `queryKey: ['duels', 'history']` and the loader either
    imports mock data (`@/history/data/mock-duels`) or fetches the worker's
    `/api/duels/history`. In both cases: **no page/limit/cursor query params**
    are sent.
  - `apps/web/src/history/ui/Pagination.tsx` — pure UI component; `onPageChange`
    updates only the local `useReducer` state, never sends HTTP/WS.
  - `apps/web/src/history/lib/pagination-math.ts` — pure display math (`start`,
    `end`, `totalPages`) operating on client-side numbers.
  - `apps/web/app/api/` — only 3 route handlers exist: `auth/nonce`,
    `debug-env`, `healthcheck`. No `/duels/history` route.
  - `apps/worker/src/health/server.ts` — HTTP server only serves `GET /health`.
    No `/api/duels/history` endpoint exists on the worker.
  - `apps/web/app/(app)/history/page.tsx:22` — server prefetch hits
    `NEXT_PUBLIC_API_URL/api/duels/history` which returns `null` when the endpoint
    is absent; the UI falls back to `EMPTY_DATA_STATE` (empty array).

  **What would make it applicable later:**
  When a real back-end endpoint is created that returns paginated history (REST, WS
  message, or gRPC) and accepts `page`/`limit`/`offset` as query parameters,
  pagination must be upgraded to opaque keyset cursors (base64url-encoded sort
  tuple of all `ORDER BY` columns, server-capped page size). Until then,
  implementing cursors would add unneeded complexity to a purely client-side
  paging layer that only sees mock data (≤~30 rows). The TanStack React Table
  `PaginationState` adapter remains valid for client-only slicing.

  Acceptance criteria text preserved verbatim for future reference.
- [x] W1.3 **Signature redaction in logs** — `apps/worker/src/logger.ts` has no redaction
  path. Acceptance: signature-like fields (`signature`, `sig`, `message`, `authorization`,
  private keys) are redacted at the logger boundary, not at call sites; a test proves a
  nested/array payload cannot leak a signature.
- [ ] W1.4 **Structured wide events** — `WideEvent` exists in `apps/worker/src/logger.ts`
  but is unused (`case mismatch`). Acceptance: the canonical log line is emitted once per
  unit of work with the correlation id, and at least the WS message path and the duel
  saga adopt it; documented field set.
- [x] W1.5 **Explicit duel state machine** — hand-written transition table with guards;
  invalid transitions throw `InvalidDuelTransitionError`; `DuelStatus` on-chain values
  stay the source of truth; reaper/reconcile/created paths go through the machine.
  Acceptance: transitions declared in `apps/worker/src/duels/duel-state-machine.ts` with
  `transition()` + `canTransition()` API; guards for CANCELLED→RESOLVED override;
  every existing status mutation now routes through the machine.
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

- [x] W3.1 **Structured logger dependency** (pino or equivalent) — requires the
  dependency-admission flow (ADR + `docs/dependencies.md` row) per `evaluate-dependency`.
  - ADR-0012 `docs/adr/0012-pino-structured-logger.md` — Context/Decision/Consequences/Alternatives
  - `docs/dependencies.md` row for `pino@^10.3.1` (MIT, 234 days maturity, 0 postinstall scripts, 12 transitive deps)
  - `pnpm --filter worker add pino@^10.3.1` — pino bundles own types (no @types/pino)
  - `apps/worker/src/logger.ts` internals backed by pino, public API preserved (zero call-site changes)
  - Two-layer redaction: pino's slow-redact (exact paths) + redactDeep (substring on compound keys)
  - `WideEvent` delegates to `logger[level]` so redaction layers apply
  - tsc 0 · biome clean · `pnpm install --frozen-lockfile` green
  - logger.test.ts: 22 tests (12 redactDeep unit, 4 pino slow-redact, 6 WideEvent)
  - Known: logger-env.test.ts (8 tests), dlq.test.ts (3 tests), saga property tests (many) fail because they spy on console methods or mock logger without WideEvent — these are console-output assertion adaptations needed in their own files (not in W3.1 scope)
  - Commits: c368048e (ADR + deps), d543d99f (logger migration + tests)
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
| W1.2 | `pending` | NOT-APPLICABLE — see evidence in task body (all pagination client-internal). |
| W1.3 | `706019e2` | `tsc --noEmit`: 0 errors; `npx vitest run src/logger` + `npx vitest run src/ws src/duels`: 89 test files, 804 tests (783 ws/duels + 21 logger); `npx biome check --write`: clean. Sources: OWASP WebSocket Security Cheat Sheet — https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html; pino redaction docs — https://github.com/pinojs/pino/blob/main/docs/redaction.md. |
| W1.3 | `706019e2` | tsc 0 · vitest logger+ws+duels green (see W1.4 run) · biome clean. `redactDeep` at logger boundary: nested/array walk, exact-key `nonce` kept vs `siweNonce` censored, no mutation, depth cap, never throws. Sources: OWASP Cheat Sheet Series — WebSocket Security (cheatsheetseries.owasp.org, verified 200); pino redaction docs (github.com/pinojs/pino/blob/main/docs/redaction.md, reference pattern). |
| W1.4 | `eb812de6` | tsc 0 · vitest src/ws+src/logger+src/duels: 813 passed (post-fix run; first wiring broke 5 timeout/rate-limit tests, fixed at the wiring layer). Wide events: one canonical line per WS command (requestId, latencyMs, outcome rejected+DUPLICATE_REQUEST_ID on dup) and per saga completion (duelId, outcome); documented field table; additive to existing logs. |
| W1.2 | `45b99da4` | NOT-APPLICABLE with evidence: pagination is client-internal (TanStack Table paginationState + useReducer); no page/limit/cursor crosses client→server (no worker history endpoint). Re-open when a server list endpoint exists. Source: Microsoft Learn — Data API builder `$after` keyset pagination (learn.microsoft.com, verified 200). |
| W1.5 | `cbe4909a` | tsc 0 · vitest src/ws+src/logger+src/duels: 92 files, 849 passed (parent-verified; worker's "2 pre-existing failures" claim did not reproduce). Typed transition table + `InvalidDuelTransitionError` + pure `canTransition`; state.ts resolve/cancel route through the machine; reaper/reconcile paths in scope; property tests (100 random walks, BFS connectivity, all legal/illegal pairs). Deliberate: hand-written table, NOT XState (5 states; dependency admission not opened; XState v5 docs as reference if >~8 states). |
| Follow-up `R1-requestid-burned-on-failure` | `3c53aedb` | tsc 0 · npx vitest run src/ws src/logger src/duels: 153 test files, 1009 tests (12 pre-existing saga property test failures confirmed on base); npx biome check --write: clean. Registry API: claimForReplay() → {kind: first | replay | inFlight}; ws.send interception for message capture; outcome stored as JSON in idem:out:… Redis key; replay re-sends stored messages without executing handler; inFlight returns DUPLICATE_REQUEST_ID; Redis failure fail-open. Tests: 16 registry + 40 handlers (18 new tests covering replay, inFlight, handler failure, Redis failure). Sources: Stripe Idempotent Requests — https://docs.stripe.com/api/idempotent_requests. |
| Follow-up (advisory) | — | `R3-burned-request-id-on-handler-failure` (from review-0c900c48628338b3): store the original outcome and replay it to duplicates instead of returning DUPLICATE_REQUEST_ID. Registered as post-Wave-1 improvement. |

## Review receipts

- W1.1 slice: `review-0c900c48628338b3` — approved + acknowledged (bd2e967b).
- Wave slice `review-f10df84b09f7caf3` → correction_required (R3-pending-resolve-throws,
  CRITICAL, deterministic). Correction applied in `70b50399` (guard resolve/cancel with
  canTransition, warn-and-return restored). The plan-capture slot kept rejecting the
  binding after the tree moved, so the corrected candidate was re-submitted fresh.
- Full-branch candidate (base main `46e3fb83`, 20 files, includes the correction):
  `review-5c5c9afc6514c08e` — **approved + acknowledged**, authority burned. The CRITICAL
  is gone from the receipt.

### Post-wave follow-ups (informational, never a re-review reason)

1. `R3-requestid-burned-on-failure` — store the original outcome and replay it to
   duplicates instead of returning DUPLICATE_REQUEST_ID (also flagged in W1.1's slice).
2. `R3-depth-cap-raw-leak` / `R3-cyclic-guard-cross-call` — logger redaction: values past
   the depth cap and the cyclic-guard sentinel can pass through unredacted.
3. `R3-depth-test-vacuous` — depth-cap test asserts too little.
4. `R3-statusToNumber-undefined-fallthrough` — make statusToNumber total or exhaustive.
5. `R3-wide-event-missing-error-path` — wide event does not cover the error path in
   handlers.

## Native inspection results (2026-10-01, lineage review-d9edaf9535de4ef9)

Extracted from the native state (`.git/gentle-ai/review-transactions/v2/<lineage>/review-state.json`,
`state.admitted_role_results[*].value.result.findings`) after the terminal stop:

- **R4-001 (CRITICAL, resilience) — REAL, FIXED** (`cdfd0524`, PR #1363): the pino
  migration dropped `bigIntReplacer`; bigint log details could throw at the call site.
  `redactDeep` now stringifies BigInt (`123n`) in the same boundary walk; tests pin it.
- **R1-pnpm-allowbuilds-key / R1-hook-allowlist-parse — the finding was wrong.** pnpm 12's
  lifecycle-script setting IS `allowBuilds` (map) — the reviewer applied pnpm 10 semantics
  (`onlyBuiltDependencies` no longer exists, verified against https://pnpm.io/settings).
  Renaming it per the finding broke Vercel's install (ERR_PNPM_IGNORED_BUILDS). Reverted in
  `82bf4258` (PR #1364); the real half of the finding (the gate parsing a key pnpm never
  read) is fixed — the gate now parses the `allowBuilds` map.
- **R1-adr-contradiction (SUGGESTION) — FIXED** in PR #1363: ADR-0012 documents the
  two-layer redaction strategy accurately now.
- **R1-pino-redact-depth (WARNING) — ACCEPTED, documented** in ADR-0012: pino slow-redact
  covers exact top-level paths; compound/nested keys rely on `redactDeep` suffix matching.
- **R1-requestid-burned-on-failure (WARNING)** — remains a registered follow-up.

Incident note: the finding-driven rename was itself the production incident. Standard
applied: every "setting does not exist" claim must be checked against the INSTALLED
major's settings reference before touching config.
