# Testing guidelines — CryptoDuels

> **Clase: N (normativa)**

Status: normative. Owner: director. Source of the methodology:
[Primo — "Cómo evitamos que el AI slop arruine nuestros tests"](https://www.primo.la/blog/como-evitamos-que-el-ai-slop-arruine-nuestros-tests) (2026-08-21), itself built on
Guillermo Rauch's *"Write tests. Not too many. Mostly integration."* and Kent C. Dodds' [Write tests](https://kentcdodds.com/blog/write-tests).

This document is the **what**. The **how** lives in the `.pi/skills/writing-tests` skill. The **gate** lives in
`scripts/check-test-hygiene.mjs`. If the three disagree, this document wins and the other two are wrong.

---

## 1. The problem this solves

Agents write tests that pass, look plausible and prove almost nothing: a mock per collaborator, assertions on
call shapes instead of observable behaviour, one giant test that covers five behaviours, and a shared helper that
hides what the test actually sets up. The suite grows, confidence does not, and every refactor costs a rewrite.

Measured state of this repository when these guidelines were adopted (2026-10-21):

| Metric | Value |
|---|---|
| Test files | 739 (web 310, worker 321, shared 36, contracts 69, subgraph 3) |
| Lines of test code | ~144,500 |
| Files with `vi.mock`/`jest.mock` | 287 of 739 (38.8%) |
| `vi.mock` calls | 596 |
| Most-mocked module | worker `logger` (152 calls) — a module with no behaviour worth faking |
| Hand-written Redis fake | 1,483 lines across 12 files, imported by 29 modules (16 test files) |
| Real-Redis test tier | `apps/worker/src/**/*.wire.test.ts` — CI job `.github/workflows/integration-tests.yml`, local Memurai (see §5.1) |

That table is the baseline. No rule below asks for a rewrite of everything at once: the gate is a **ratchet**, so
the number can only go down (§9).

## 2. The one principle

> **Exercise the highest level that can observe the behaviour, with the fewest mocks possible.**

Two consequences, and they are the whole document:

1. **Higher level ⇒ fewer tests ⇒ less coupling to implementation.** A test at the seam where a player's action
   becomes an on-chain operation covers routing, validation, state transitions and persistence at once. Five unit
   tests over the same code cover five functions and break on five refactors.
2. **Mocks track coupling, not coverage.** Every mock is a claim you wrote about how two components interact. When
   you mock storage, chain or our own modules, the claim replaces the product: the test keeps passing while the
   product is broken. That is the failure mode we are eliminating — not "tests with mocks are bad", but "a mock at
   the wrong boundary is a lie that compiles".

## 3. Rules

`MUST` is enforced by `pnpm test:hygiene` or CI. `SHOULD` is reviewed by the human and by the adversarial
reviewer. Each rule names its evidence.

### T1 — Stub the wire, never the domain. `MUST`

A test may replace a **transport boundary**: TCP/TLS socket, HTTP `fetch`, an EIP-1193 provider, `fs`, `Date`,
`Math.random`, `crypto.randomUUID`. A test may **not** replace a module of our own source, nor any dependency that
holds state we depend on (Redis client, viem `publicClient`, DB, queues).

- Forbidden: `vi.mock('ioredis')`, `vi.mock('viem')`, `vi.mock('@/shared/lib/env')`, `vi.mock('@/contracts/addresses')`,
  `vi.mock('../logger.js')`, `vi.mock('@/matchmaking/data/matchmaking-data')`, any `vi.mock` whose id resolves inside
  `apps/*/src` or `packages/*/src`.
- Allowed, and preferred: a **wire-level test** against real infrastructure (`*.wire.test.ts`), or a fake at the
  transport edge (an EIP-1193 `request()` fake, an `undici` `MockAgent`, an `fs` temp dir).
  Worker doubles and the wire harness live in `apps/worker/test-support/` — a sibling of `src/`,
  never inside it: `src/` is production code, and doubles kept there get measured as production
  (see #1602, where that cost five points of coverage for six weeks).
  Assertion helpers are the other case: `packages/shared/src/testing/find-message.ts`
  stays where it is, because it does not re-implement infrastructure — it reads our
  own output. A double stands in for something outside the system; a helper operates
  on what the system produced. Only the first one distorts coverage.
- Corollary from Primo: *"Nunca mockear el storage: o usás una DB de verdad, o reescribís la función para que sea
  pura."* If you cannot use the real thing, the answer is a **seam in production code** (injected client/clock/logger),
  not a fake in the test. The seam is a real design improvement: it is what lets the same code run against Memurai,
  Redis, or a fork in CI.
- Why it matters at our scale: the 1,483-line Redis fake reimplements sorted sets, pipelines, pub/sub and Lua
  semantics by hand. It drifts silently from Redis 8 semantics, it cannot reproduce concurrency (the reason our
  matchmaking has a Lua script at all), and it is the one place where a passing test can coexist with a production
  incident. Real Redis at 10k concurrents is not an integration detail; it is the thing under test.

### T2 — No change-detector tests. `MUST` (partially automated)

A test is a change detector when it breaks on an edit that does not change observable behaviour. The two shapes we
ban:

- Assertions whose only subject is a spy: `expect(redis.set).toHaveBeenCalledWith(...)`,
  `expect(logger.info).toHaveBeenCalled()`.
- Assertions on internal call order or on the shape of private objects.

The gate flags a test block whose **only** assertions are `toHaveBeenCalled*`/`toHaveBeenNthCalledWith`. Everything
else is review. The fix is always the same: assert the effect (the row exists, the event was emitted, the player's
balance changed, the WS frame arrived), not the call.

Reference: [Google Testing on the Toilet — Change-Detector Tests Considered Harmful](https://testing.googleblog.com/2015/01/testing-on-toilet-change-detector-tests.html).

### T3 — Test size: 30–45 lines per test body. `MUST` (warn > 45, error > 80)

Measured per `it`/`test` block including its setup, not per file. A block over 45 lines is a signal that it covers
more than one behaviour; over 80 it is two or three tests wearing a trench coat. Split it. If splitting requires
shared mutable setup, the setup is the problem.

### T4 — DAMP, not DRY. `MUST` (review)

Each test states its own data inline: the address, the amount, the tier, the expected error. Duplication between
tests is **cheap**; the indirection that removes it is **expensive**, because the reader must reconstruct the
fixture in their head. Shared helpers are allowed only for mechanical, behaviour-free construction
(`newAddress()`, `buildDuelRow({...})`) and must never hide an assertion, a wait, or a state transition.

Reference: [Testing on the Toilet — Test Behavior, Not Implementation](https://testing.googleblog.com/2013/08/testing-on-toilet-test-behavior-not.html).

### T5 — Table-driven only for identical bodies. `MUST` (review)

`it.each` is correct when the body is byte-identical and only input/output vary (pure functions, parsers,
`parseUnits` boundaries, `bps` splits). If a case needs a different assertion or a different setup, it is a
separate test with its own name. A table whose rows carry branches is DRY applied to the wrong dimension.

### T6 — Choose the tier by the shape of the code, not by preference. `MUST` (§4)

### T7 — One test per equivalence class. `MUST` (review)

Partition the input universe into classes where the system behaves identically; write one test per class, not one
per value. Example for `parseAmount(input, decimals)`: empty, whitespace, non-numeric, negative, zero, sub-unit
precision (rounding down), exact max, above `uint256`, locale separator. Eight classes, eight tests, not forty.

### T8 — Filter before writing. `MUST` (review)

For every test you are about to write, answer in the PR description or the commit body:

1. Which production edit would make this test fail? (name the file and the edit)
2. Is that edit a bug, or a legal refactor? If legal, the test is a change detector — delete or rewrite it.
3. Is there already a higher-level test that fails on that edit? If yes, you are about to write a duplicate.
4. If it fails, who is paged, and what do they do? If nobody, the test buys nothing.

### T9 — Break the code by hand. `MUST` for new behaviour, `SHOULD` for refactors

After a test is green, make the one-line edit from T8 in the production file, watch it go red, revert. This is manual
mutation testing and it is the only cheap proof that a test is load-bearing. Stryker (`pnpm test:mutation:worker`,
`pnpm test:mutation:web`) extends this to the whole diff when a suite is mature.

### T10 — Assert every observable effect of the rule under test. `MUST`

For a "reject invalid input" rule: the exit code/error, the message, **and** that nothing was written and no counter
moved. For a "resolve duel" rule: the payout, the fee, the state transition, the event, and idempotency on replay.
Tests that assert only the happy field are how double-payout bugs survive a green suite.

### T11 — Determinism is not optional. `MUST`

No real sleeps (`setTimeout` in a test), no wall-clock dependence, no random without a seeded generator, no reliance
on Redis DB state left by another test, no ordering assumption between files. Use fake timers at the boundary
(`vi.useFakeTimers()`), seeded `fast-check`, and per-test key namespacing. In the wire tier, the DB is shared
(`maxWorkers: 1`) precisely because parallel workers cannot share Redis state — do not add `isolate: false`
elsewhere to "make it faster".

### T12 — A test that cannot fail is worse than no test. `MUST`

Ban: `expect(true).toBe(true)`, tests with no assertion, tests whose assertion is inside a `try`, `skip`/`todo`
left in `main` (already gated by `scripts/check-skip-todo-markers.mjs`), and `catch` blocks that swallow the failure.

How the gate recognises an assertion: a vitest/jest matcher (including type-level ones such as
`expectTypeOf<T>().toEqualTypeOf<U>()`), a chai matcher over Hardhat, `assert.*` from `node:assert`, `fc.assert(...)`
for properties, a **Playwright wait that rejects on timeout** (`page.waitForURL`, `waitForResponse`,
`waitForFunction`, `waitForSelector`, `waitForLoadState`, `waitForEvent`), or a call to an **assertion helper
under the naming convention** `expect*`, `assert*`, `check*`, `ensure*`, `verify*` (`checkInvariant(...)`,
`expectZeroAddressRevert(...)`). The convention is part of the rule: a helper that asserts must be named like
it, or the gate cannot see it — and a helper that is *not* an assertion must not be named like one. This
applies to flow helpers too: `verifySkillDuelForfeitFlow(...)` drives the UI and asserts the on-chain outcome,
so it is named `verify*`; a helper that only drives keeps a `run*`/`open*` name and earns no credit.
`"Does not crash"` is not an assertion; assert the effect that makes crashing impossible.

## 4. Tier decision matrix

The correct tier is a property of the code, not of the author's mood. Read the left column; the row decides.

| What you are changing | Tier | Infrastructure | Example in this repo |
|---|---|---|---|
| Pure logic: parsers, seed→outcome, money/BigInt math, Zod schemas, state-machine guards | **Unit** (no I/O, no mocks) | none | `packages/shared/src/**` seeds, `bps` fee split |
| Self-contained logic that reads/writes state | **Wire integration** with real state | real Redis (`*.wire.test.ts`), real temp DB | `apps/worker/src/matchmaking/redis-concurrency.wire.test.ts` |
| Protocol decoding, ABI encoding, WS payloads, event logs | **Golden** | pinned fixtures | `apps/worker/tests/golden/pinned-decoder-output/saigon` |
| A feature that spans worker + chain + client (duel creation, resolution, payout) | **Integration** (real Redis + forked chain) | anvil/Hardhat fork, operator funded, real event listener | to be built (Slice C) |
| Money movement, permissions, auth, idempotency | **Integration + invariant** | same as above; plus Foundry invariants for contracts | `contracts/test/**` accounting invariants |
| React UI behaviour (render, form, state) | **Component/page** with the real provider tree (QueryClient, WS context, wallets as EIP-1193 fake) | jsdom + MSW at HTTP only | `apps/web/**/__tests__` |
| Player-visible money path in the browser (deposit, approve, duel entry) | **E2E** | Playwright, real stack or Saigon (`apps/web/e2e-integration`) | `scripts/e2e-affected.mjs` money-path tier |
| Load, concurrency, p99, backlog | **Load/soak** | k6 | `tests/load/ws-matchmaking.ts` |
| Solidity unit behaviour | **Contract test** on a real EVM | Hardhat network, no EVM mocks | `contracts/test` |

Rules of thumb that resolve ties:

- **Two candidate tiers ⇒ pick the higher one.** The higher test is fewer tests and survives refactors.
- **The chain is never mocked.** Contracts run on a real EVM (Hardhat/Foundry). The worker sees chain through a
  transport; a forked chain is cheaper than a viem mock and infinitely more truthful.
- **The browser gets Playwright only where money or auth is visible.** Everything else at component level — a
  browser test that asserts a CSS class is a slow change detector.
- **Scale (S6).** Behaviour that only exists under concurrency — Lua-atomic pairing, nonce serialisation, pub/sub
  fan-out, reconnection storms — cannot be proven by any mock. Those are wire/load tests by construction. At 10k
  concurrents the failure modes are ordering, duplication and backpressure; each one is a test at the transport
  level or it is not tested.

## 5. Seam taxonomy

| Boundary | Legitimate substitute | Forbidden |
|---|---|---|
| Redis | real Redis (Memurai local, service container in CI), DB 15, `maxWorkers: 1` | any in-memory reimplementation of commands, `ioredis-mock` |
| RPC / chain | forked anvil or Hardhat node with deployed fixtures | `vi.mock('viem')`, mocking `publicClient.readContract` |
| Operator wallet | funded local key on the fork | mocking `walletClient.sendTransaction` |
| HTTP from worker/browser | `undici` `MockAgent` / MSW handlers | mocking our own `fetch` wrapper module |
| Wallet in browser | fake EIP-1193 provider (`request({method})`) injected into a real Wagmi config | mocking `useAccount`/`useWriteContract`/`@/wallet/hooks/*` |
| Env / config | set `process.env` before import, or inject a validated config object | `vi.mock('@/shared/lib/env')` |
| Clock / randomness | injected clock, seeded generator, fake timers | `vi.spyOn(Date, 'now')` scattered per file |
| Logger | injected sink / harness that captures wide events | `vi.mock('../logger.js')` (152 files today) |

The pattern behind the table: **replace the edge of the system, keep the middle real.** Anything you cannot
replace at the edge is telling you the production code lacks a seam — add it (T1 corollary), it is the same change
that makes the worker testable against a real Redis and a real chain.

## 5.1 Running the wire tier locally

The wire tier is the only place where Redis behaviour is real: Lua atomicity, `ZPOPMIN` ordering, `EXPIRE`
semantics, pub/sub fan-out. It needs a Redis on the machine, disposable and local.

**Not Railway production.** The worker's instance lives behind `redis.railway.internal`, a private name that
does not resolve outside Railway; reaching it from a laptop means publishing a TCP proxy to the production
datastore, and a wire test that calls `clear()` there is an incident, not a test.

**Local: Memurai, started on demand.** Windows-native Redis 8.2 build, no Docker, no Windows service.

```bash
node scripts/dev/redis-local.mjs start     # alias: pnpm wire:redis start
pnpm --filter worker test:integration      # runs every *.wire.test.ts
node scripts/dev/redis-local.mjs stop
```

Config lives with the binaries (`%MEMURAI_HOME%\memurai-local.conf`, default `Y:\DEV\Memurai`): loopback
only, `save ""`, no append-only file. Nothing worth persisting, nothing reachable from the network.

**Version divergence, stated up front:** Memurai reports Redis API 8.2 while CI runs `redis:8.8-alpine`, and
Production runs whatever version the managed instance reports. A wire test must use commands present in the
oldest of the three (today 8.2). A test that needs a newer command gets an explicit version guard, never a
silent pass. If a wire suite skips itself, CI already fails (`scripts/assert-wire-tier-ran.mjs`) — a wire
tier that does not run is worse than none.

## 6. What good looks like

Worker, money path. Before: four mocks, assertions on call shape, one test covering three behaviours.

```ts
it('resolves a duel and pays the winner', async () => {
  const redis = { set: vi.fn(), get: vi.fn().mockResolvedValue('pending') };
  const wallet = { sendTransaction: vi.fn().mockResolvedValue('0xabc') };
  const logger = { info: vi.fn() };
  await resolveDuel({ redis, wallet, logger }, duelId);
  expect(redis.set).toHaveBeenCalledWith(`duel:${duelId}`, 'resolved');
  expect(wallet.sendTransaction).toHaveBeenCalledTimes(1);
  expect(logger.info).toHaveBeenCalled();
});
```

After: real Redis, real fork, three separate tests, each naming one rule.

```ts
// wire tier: real Redis on DB 15, forked Ronin with a deployed vault, funded operator key
it('pays the winner the pot minus the protocol fee', async () => {
  const duel = await seedResolvedDuel({ wager: 10_000_000n, feeBps: 250 });
  await resolveDuel(ctx, duel.id);
  expect(await usdc.balanceOf(duel.winner)).toBe(10_000_000n - 250_000n);
  expect(await usdc.balanceOf(duel.loser)).toBe(0n);
});

it('is idempotent when the same resolution is replayed', async () => {
  const duel = await seedResolvedDuel({ wager: 10_000_000n, feeBps: 250 });
  await resolveDuel(ctx, duel.id);
  await resolveDuel(ctx, duel.id);
  expect(await usdc.balanceOf(duel.winner)).toBe(9_750_000n);
});

it('leaves the duel pending and pays nobody when the operator transaction reverts', async () => {
  const duel = await seedResolvedDuel({ wager: 10_000_000n, feeBps: 250 });
  await drainOperatorBalance(ctx);
  await expect(resolveDuel(ctx, duel.id)).rejects.toThrow(OperatorUnderfunded);
  expect(await redis.hget(`duel:${duel.id}`, 'status')).toBe('pending');
  expect(await usdc.balanceOf(duel.winner)).toBe(0n);
});
```

The second version is longer in total, shorter per test, and it is the one that catches a double payout.

## 7. How to decide what to test

1. **List the rules the change introduces**, one sentence each, in the PR description.
2. **Per rule, pick the tier** from §4.
3. **Per rule, partition inputs** into equivalence classes (T7); drop classes a higher test already covers (T8.3).
4. **Write the class set**, not the value set. If a class needs a special setup, it is its own test.
5. **Break the product** for each new test (T9).
6. **Delete the test that no edit can break.** A suite is a budget; spend it on rules.

## 8. Non-goals

- This is not a coverage target. Coverage is a floor for "did anyone execute this line", not a definition of quality;
  a 100%-covered function with change-detector assertions scores zero here.
- This is not a ban on mocks. Boundary fakes are the recommended tool (§5).
- This is not an argument for slow tests. The wire tier is bounded, single-worker and scoped to money paths; the
  fast tier stays fast.

## 9. Enforcement and migration

| Layer | Mechanism |
|---|---|
| Deterministic (`error`) | `pnpm test:hygiene` → `scripts/check-test-hygiene.mjs`. **Ratchet**: violations are counted per file and rule and compared against `scripts/test-hygiene-baseline.json`. Growth of an `error` rule ⇒ exit 1. `error` rules: `forbidden-mock`, `storage-mock-library`, `no-assertion`, `test-too-long-critical` (>80 lines). |
| Deterministic (`warn`) | `call-only-assertions` and `test-too-long` (36–80 lines) are reported and never fail: whether they are wrong depends on what the test observes, and that is review, not grep. |
| Ratchet hygiene | Removing a violation ⇒ run `pnpm test:hygiene --update-baseline` in the same commit, so the ceiling only goes down. The gate prints every shrink it detects. |
| Deterministic | Biome (`biome.json`) for what it can express: no focused tests, no `skip`, no empty test body. |
| Review | T2 (semantic), T4, T5, T7, T8, T10 — the adversarial reviewer and the human check them; the PR template asks for the T8 answers. |
| CI | `.github/workflows/test-hygiene.yml` runs the gate's own 24 unit tests, then the gate, then the KPI report. |

KPIs reported by `--report` (target direction):

| KPI | Now | Direction |
|---|---|---|
| Files with any `vi.mock` | 287 / 739 | down |
| Storage/chain/own-source mocks | measured by the gate | down to 0 |
| Test blocks > 45 lines | measured by the gate | down |
| Real-infrastructure test share | 0 in CI | up |

Migration order is by risk, not by directory: money paths, auth and idempotency first; UI cosmetics last. The
program is tracked in `odd/tasks/test-quality-anti-slop.md`.

## 10. References

- Primo, [Cómo evitamos que el AI slop arruine nuestros tests](https://www.primo.la/blog/como-evitamos-que-el-ai-slop-arruine-nuestros-tests) — methodology and before/after.
- Guillermo Rauch, *Write tests. Not too many. Mostly integration.* (2016).
- Kent C. Dodds, [Write tests](https://kentcdodds.com/blog/write-tests).
- Google Testing Blog, [Change-Detector Tests Considered Harmful](https://testing.googleblog.com/2015/01/testing-on-toilet-change-detector-tests.html).
- Google Testing Blog, [Test Behavior, Not Implementation](https://testing.googleblog.com/2013/08/testing-on-toilet-test-behavior-not.html).
- Birgitta Böckeler, Harness Engineering (feedforward / feedback), via Primo.
