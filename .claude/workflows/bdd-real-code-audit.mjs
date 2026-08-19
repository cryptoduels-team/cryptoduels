export const meta = {
  name: 'bdd-real-code-audit',
  description: 'Audit all BDD scenarios for real code exercise',
  phases: [
    { title: 'Domain Audit', detail: 'Narrow audit per domain (auth, duel, mm, game-res, ws, events, monitoring)' },
    { title: 'Adversarial Review', detail: 'Critical reviewer rejects spec-bypass stubs' },
    { title: 'Fix Phase', detail: 'Fix rejected scenarios' },
  ],
};

// ── DOMAIN MAPPING ──────────────────────────────────────────────────

// Phase 1: Auth & Wallet (01-auth-wallet)
// Features: authentication/auth-siwe.feature, auth-deposit.feature, auth-deposit-errors.feature,
//           auth-withdraw.feature, auth-withdraw-errors.feature, auth-sessions.feature
// Step defs: specs/step-definitions/auth/*.ts
const AUTH_FILES = [
  'specs/features/authentication/auth-siwe.feature',
  'specs/features/authentication/auth-deposit.feature',
  'specs/features/authentication/auth-deposit-errors.feature',
  'specs/features/authentication/auth-withdraw.feature',
  'specs/features/authentication/auth-withdraw-errors.feature',
  'specs/features/authentication/auth-sessions.feature',
  'specs/step-definitions/auth/auth-then.ts',
  'specs/step-definitions/auth/auth-when.ts',
  'specs/step-definitions/auth/auth-deposit.then.ts',
  'specs/step-definitions/auth/auth-withdraw.given.ts',
  'specs/step-definitions/auth/auth-withdraw.when.ts',
  'specs/step-definitions/auth/auth-withdraw.then.ts',
  'specs/step-definitions/auth/auth-sessions.steps.ts',
  'specs/step-definitions/auth/auth-siwe-more.steps.ts',
  'specs/step-definitions/auth/_simple-test.steps.ts',
];

// Phase 2: Duel Lifecycle (02-duel-lifecycle)
const DUEL_FILES = [
  'specs/features/02-duel-lifecycle-saga.feature',
  'specs/features/02-duel-lifecycle-state.feature',
  'specs/features/02-duel-lifecycle-cancel.feature',
  'specs/features/02-duel-lifecycle-induel.feature',
  'specs/features/02-duel-lifecycle-vrf.feature',
  'specs/step-definitions/duel-lifecycle/*.ts',
];

// Phase 3: Matchmaking Engine (03-matchmaking-engine)
const MM_FILES = [
  'specs/features/matchmaking/fifo-matching.feature',
  'specs/features/matchmaking/queue-matching.feature',
  'specs/features/matchmaking/queue-ops.feature',
  'specs/features/matchmaking/queue-timeouts.feature',
  'specs/features/matchmaking/queue-validation.feature',
  'specs/features/matchmaking/queue-reconnect.feature',
  'specs/features/matchmaking/queue-multiworker.feature',
  'specs/features/matchmaking/reconnect.feature',
  'specs/features/matchmaking/timeouts.feature',
  'specs/features/matchmaking/multi-worker.feature',
  'specs/step-definitions/matchmaking/*.ts',
];

// Phase 4: Game Resolution (04-game-resolution)
const GAME_RES_FILES = [
  'specs/features/game-resolution/vrf-integration.feature',
  'specs/features/game-resolution/prize-distribution.feature',
  'specs/features/game-resolution/pong-resolution.feature',
  'specs/features/game-resolution/pong-ticker.feature',
  'specs/features/game-resolution/chess-resolution.feature',
  'specs/step-definitions/game-resolution/*.ts',
];

// Phase 5: WS Protocol (05-ws-protocol)
const WS_FILES = [
  'specs/features/websocket-core/client-messages.feature',
  'specs/features/websocket-core/server-messages.feature',
  'specs/features/websocket-core/heartbeat.feature',
  'specs/features/websocket-core/rate-limiting.feature',
  'specs/features/websocket-core/validation.feature',
  'specs/features/websocket-core/session-management.feature',
  'specs/step-definitions/ws/*.ts',
];

// Phase 6: Blockchain Events (06-blockchain-events)
const EVENT_FILES = [
  'specs/features/events/listener-subscription.feature',
  'specs/features/events/listener-backfill.feature',
  'specs/features/events/pubsub-broadcast.feature',
  'specs/features/events/pubsub-sharding.feature',
  'specs/features/events/reorg-scenarios.feature',
  'specs/step-definitions/events/*.ts',
];

// Phase 7: Monitoring & Reliability (07-monitoring-reliability)
const MON_FILES = [
  'specs/features/monitoring-reliability/health-checks.feature',
  'specs/features/monitoring-reliability/graceful-shutdown.feature',
  'specs/features/monitoring-reliability/circuit-breaker.feature',
  'specs/features/monitoring-reliability/retry.feature',
  'specs/features/monitoring-reliability/saga-circuit-breaker.feature',
  'specs/features/monitoring-reliability/balance-monitor.feature',
  'specs/features/monitoring-reliability/duel-reaper.feature',
  'specs/step-definitions/monitoring-reliability/*.ts',
];

// ── PHASE 1: DOMAIN AUDIT ─────────────────────────────────────────

log('Starting BDD real-code audit across all 7 phases...');

// We'll audit each domain sequentially, starting with the most critical.
// Each domain gets a focused agent that reads the feature + step defs + production code.

// ── AUTH DOMAIN ────────────────────────────────────────────────────
log('Phase 1: Auditing Auth & Wallet domain...');

const AUTH_RESULT = await agent(
  `Audit the Auth & Wallet BDD domain for REAL CODE EXERCISE (D2 rule).

THE RULE (Grill Gate D2): Each step definition must exercise production code real.
Spec-bypass stubs se reescriben o eliminan. If a scenario cannot exercise real code
→ unit test Vitest, not BDD.

WHAT TO CHECK (be ruthless):

1. READ every feature file in: ${AUTH_FILES.slice(0,6).join(', ')}
2. READ every step definition in: ${AUTH_FILES.slice(6).join(', ')}
3. READ the production code that these steps should exercise:
   - apps/worker/src/auth/siwe-verifier.ts or similar (TestableSiweVerifier)
   - apps/worker/src/auth/nonce-manager.ts (NonceManager)
   - apps/worker/src/auth/session-manager.ts (SessionManager)
   - apps/worker/src/vault/*.ts (Vault.deposit, Vault.withdraw, Vault.approve, Vault.hasAllowance, Vault.getBalance)
   - packages/shared/src/ (shared auth types)

FOR EACH SCENARIO, classify it as:
  ✅ REAL: The When calls real production code AND the Then verifies real state/behavior
  ⚠️  PARTIAL: The When calls production code but the Then is a stub (this.state.x = true)
  ❌ STUB: Neither When nor Then exercise production code — this is a "fake BDD scenario"

CRITICAL PATTERNS TO FLAG:
  - Then steps that just do `this.state.x = true` or `this.state.x = 'some-string'`
  - Then steps that do `// Event registered` with no verification
  - Then steps that have empty bodies: function() { }
  - When steps with try/catch that silently absorb errors
  - Steps that use fallback simulation when bddAuthHelper is missing: `} catch { this.state.foo = 'simulated' }`
  - Steps where authResult.success check passes even when authResult is never set

FOR EACH rejected scenario, provide:
  - Feature file name + scenario line
  - What's wrong (specific step name + specific step def file line)
  - What production code it SHOULD exercise
  - How to fix it (rewrite step, or move to Vitest)

OUTPUT FORMAT:
  === AUTH AUDIT ===
  Total scenarios: N
  ✅ Real: N (list feature:scenario)
  ⚠️  Partial: N (list with why)
  ❌ Stub: N (list with why + specific step def line)

  === REJECTED SCENARIOS ===
  1. auth-siwe.feature: "Login exitoso con firma SIWE válida"
     - Step: "el worker verifica la firma contra la blockchain en red Ronin" (line ~297 auth-siwe-more.steps.ts)
     - Problem: When step calls helper.verifier.verify() but falls back to { success: true } in catch block
     - Fix: Remove catch fallback, require bddAuthHelper, verify authResult.success in Then
     - Production code: TestableSiweVerifier.verify()
  ...

  === SPEC-BYPASS STUBS (must be eliminated) ===
  - List each Then step that is a stub, with file:line and suggested fix

  === VERIFICATION: What production code does each When call? ===
  - Table: When pattern → step def file:line → production function → does Then verify? (yes/no/partial)
`,
  {
    label: 'auth-audit',
    phase: 'Domain Audit',
  }
);

log('Phase 2: Auditing Duel Lifecycle domain...');

const DUEL_RESULT = await agent(
  `Audit the Duel Lifecycle BDD domain for REAL CODE EXERCISE (D2 rule).

THE RULE (Grill Gate D2): Each step definition must exercise production code real.
Spec-bypass stubs se reescriben o eliminan. If a scenario cannot exercise real code
→ unit test Vitest, not BDD.

READ every feature file in:
  - specs/features/02-duel-lifecycle-saga.feature
  - specs/features/02-duel-lifecycle-state.feature
  - specs/features/02-duel-lifecycle-cancel.feature
  - specs/features/02-duel-lifecycle-induel.feature
  - specs/features/02-duel-lifecycle-vrf.feature

READ every step definition in specs/step-definitions/duel-lifecycle/*.ts

READ the production code:
  - apps/worker/src/duel/saga/ (createDuelSaga, compensation saga)
  - apps/worker/src/duel/state-machine/ (DuelStatus transitions)
  - apps/worker/src/matchmaking/ (tryMatch, clearDuel)
  - contracts/ (Vault.createDuel, resolveDuel, resolveSkillDuel, VRF callback)

FOR EACH SCENARIO classify as:
  ✅ REAL: When calls real code, Then verifies real state
  ⚠️  PARTIAL: When calls code, Then is stub
  ❌ STUB: Neither exercises real code

CRITICAL: For saga scenarios, check:
  - Does createDuelSaga real get called?
  - Does clearDuel real get called during compensation?
  - Does the Then verify the saga state changed (Redis, on-chain state)?
  - Or does it just check this.state.x = 'something'?

FOR SCENARIOS with VRF:
  - Does the scenario exercise real VRF callback handling?
  - Or does it use a mock/bot that doesn't touch production code?

OUTPUT FORMAT:
  === DUEL LIFECYCLE AUDIT ===
  Total scenarios: N
  ✅ Real: N
  ⚠️  Partial: N
  ❌ Stub: N

  === REJECTED SCENARIOS ===
  1. feature:line — reason → fix

  === SPEC-BYPASS STUBS ===
  - List stubs with file:line

  === PRODUCTION CODE EXERCISE MAP ===
  - Each When → production function → Then verifies?
`,
  {
    label: 'duel-audit',
    phase: 'Domain Audit',
  }
);

log('Phase 3: Auditing Matchmaking domain...');

const MM_RESULT = await agent(
  `Audit the Matchmaking Engine BDD domain for REAL CODE EXERCISE (D2 rule).

READ these feature files:
  - specs/features/matchmaking/fifo-matching.feature
  - specs/features/matchmaking/queue-matching.feature
  - specs/features/matchmaking/queue-ops.feature
  - specs/features/matchmaking/queue-timeouts.feature
  - specs/features/matchmaking/queue-validation.feature
  - specs/features/matchmaking/queue-reconnect.feature
  - specs/features/matchmaking/queue-multiworker.feature
  - specs/features/matchmaking/reconnect.feature
  - specs/features/matchmaking/timeouts.feature
  - specs/features/matchmaking/multi-worker.feature
  - specs/features/duel-matching.feature

READ step definitions in specs/step-definitions/matchmaking/*.ts

READ production code:
  - apps/worker/src/matchmaking/matchmaking-queue.ts (MatchmakingQueue in-memory)
  - apps/worker/src/matchmaking/c4-redis.ts (RedisMatchmakingQueue)
  - apps/worker/src/matchmaking/try-match.ts (atomic pair logic)
  - apps/worker/src/matchmaking/join-queue.ts (queue join handler)
  - apps/worker/src/matchmaking/leave-queue.ts
  - apps/worker/src/matchmaking/reconnect.ts
  - packages/shared/src/constants/tiers.ts (TierConfig)

FOR EACH SCENARIO classify as:
  ✅ REAL: When calls MatchmakingQueue.addPlayer/tryMatch/clearDuel real, Then verifies real queue state
  ⚠️  PARTIAL: When calls code, Then verifies state but via stub
  ❌ STUB: Both stubs

CRITICAL PATTERNS:
  - Does tryMatch call real queue.shift() or Lua script?
  - Does join-queue.ts real handler get called?
  - Does Then verify queue depth, player position, or just this.state?
  - Does reconnect use real GracePeriodEntry?

FOR RECONNECT scenarios:
  - Does it exercise real grace period with TTL/timeout?
  - Does position restore work via real Redis key or in-memory map?

OUTPUT FORMAT:
  === MATCHMAKING AUDIT ===
  Total scenarios: N
  ✅ Real: N
  ⚠️  Partial: N
  ❌ Stub: N

  === REJECTED SCENARIOS ===
  ...

  === PRODUCTION CODE EXERCISE MAP ===
  ...
`,
  {
    label: 'mm-audit',
    phase: 'Domain Audit',
  }
);

// Continue with remaining domains in parallel
log('Phases 4-7: Auditing remaining domains in parallel...');

const [GAME_RES_RESULT, WS_RESULT, EVENT_RESULT, MON_RESULT] = await parallel(
  () => agent(
    `Audit the Game Resolution BDD domain for REAL CODE EXERCISE (D2 rule).

READ:
  - specs/features/game-resolution/vrf-integration.feature
  - specs/features/game-resolution/prize-distribution.feature
  - specs/features/game-resolution/pong-resolution.feature
  - specs/features/game-resolution/pong-ticker.feature
  - specs/features/game-resolution/chess-resolution.feature
  - specs/step-definitions/game-resolution/*.ts

READ production code:
  - contracts/src/GameResolver.sol mirrors in worker (vrf-seed-calculation.ts)
  - apps/worker/src/pong/ (pong ticker, resolution, sudden death)
  - apps/worker/src/chess/ (game resolution, anti-cheat)
  - apps/worker/src/vault/ (resolveDuel, resolveSkillDuel, resolveSkillDuelDraw)

Classify each scenario:
  ✅ REAL: GameResolver.calc() or pong resolution real code exercised
  ⚠️  PARTIAL: Prize calc but Then is stub
  ❌ STUB: Neither exercises real code

CRITICAL: Chess resolution — does it use real chess.js engine?
CRITICAL: Pong — does ticker use real game state?
CRITICAL: VRF — does it exercise real seed calculation, not just state flags?

OUTPUT:
  === GAME RESOLUTION AUDIT ===
  Total: N, ✅: N, ⚠️: N, ❌: N
  REJECTED: [...list]
  PROD CODE MAP: [...]
`,
    { label: 'game-res-audit', phase: 'Domain Audit' }
  ),
  () => agent(
    `Audit the WebSocket Protocol BDD domain for REAL CODE EXERCISE (D2 rule).

READ:
  - specs/features/websocket-core/client-messages.feature
  - specs/features/websocket-core/server-messages.feature
  - specs/features/websocket-core/heartbeat.feature
  - specs/features/websocket-core/rate-limiting.feature
  - specs/features/websocket-core/validation.feature
  - specs/features/websocket-core/session-management.feature
  - specs/step-definitions/ws/*.ts

READ production code:
  - apps/worker/src/websocket/ (message validation, rate limiting, heartbeat, sessions)
  - packages/shared/src/websocket/ (message types, validation schemas)

Classify:
  ✅ REAL: Message validation, rate limiter, heartbeat timer exercised
  ⚠️  PARTIAL: Structure correct but Then is stub
  ❌ STUB: Fake WS messages

OUTPUT:
  === WS PROTOCOL AUDIT ===
  Total: N, ✅: N, ⚠️: N, ❌: N
  REJECTED: [...]
  PROD CODE MAP: [...]
`,
    { label: 'ws-audit', phase: 'Domain Audit' }
  ),
  () => agent(
    `Audit the Blockchain Events BDD domain for REAL CODE EXERCISE (D2 rule).

READ:
  - specs/features/events/listener-subscription.feature
  - specs/features/events/listener-backfill.feature
  - specs/features/events/pubsub-broadcast.feature
  - specs/features/events/pubsub-sharding.feature
  - specs/features/events/reorg-scenarios.feature
  - specs/step-definitions/events/*.ts

READ production code:
  - apps/worker/src/events/listener.ts (on-chain event listener)
  - apps/worker/src/events/processor.ts (event processors)
  - apps/worker/src/events/pubsub.ts (Redis pub/sub)

Classify:
  ✅ REAL: Event listener subscription, backfill, reorg handling real
  ⚠️  PARTIAL: Structure but Then stub
  ❌ STUB: Fake events

OUTPUT:
  === BLOCKCHAIN EVENTS AUDIT ===
  Total: N, ✅: N, ⚠️: N, ❌: N
  REJECTED: [...]
  PROD CODE MAP: [...]
`,
    { label: 'events-audit', phase: 'Domain Audit' }
  ),
  () => agent(
    `Audit the Monitoring & Reliability BDD domain for REAL CODE EXERCISE (D2 rule).

READ:
  - specs/features/monitoring-reliability/health-checks.feature
  - specs/features/monitoring-reliability/graceful-shutdown.feature
  - specs/features/monitoring-reliability/circuit-breaker.feature
  - specs/features/monitoring-reliability/retry.feature
  - specs/features/monitoring-reliability/saga-circuit-breaker.feature
  - specs/features/monitoring-reliability/balance-monitor.feature
  - specs/features/monitoring-reliability/duel-reaper.feature
  - specs/step-definitions/monitoring-reliability/*.ts

READ production code:
  - apps/worker/src/monitoring/health-checks.ts
  - apps/worker/src/monitoring/circuit-breaker.ts
  - apps/worker/src/monitoring/retry.ts
  - apps/worker/src/monitoring/shutdown.ts
  - apps/worker/src/monitoring/balance-monitor.ts
  - apps/worker/src/duel/duel-reaper.ts

Classify:
  ✅ REAL: Circuit breaker state transitions, health server, retry backoff real
  ⚠️  PARTIAL: Structure but stub Then
  ❌ STUB: Fake metrics

CRITICAL: Does circuit breaker actually track failures and transition open?
CRITICAL: Does health check server actually respond to HTTP?
CRITICAL: Does retry actually increment counter and backoff?

OUTPUT:
  === MONITORING AUDIT ===
  Total: N, ✅: N, ⚠️: N, ❌: N
  REJECTED: [...]
  PROD CODE MAP: [...]
`,
    { label: 'mon-audit', phase: 'Domain Audit' }
  ),
);

// ── SYNTHESIS ──────────────────────────────────────────────────────

log('All domain audits complete. Synthesizing results...');

log('\n\n=== COMPLETE BDD REAL-CODE AUDIT REPORT ===\n');

[AUTH_RESULT, DUEL_RESULT, MM_RESULT, GAME_RES_RESULT, WS_RESULT, EVENT_RESULT, MON_RESULT].forEach((r, i) => {
  if (r) log(`\n--- Domain ${i + 1} ---\n${r}\n`);
});