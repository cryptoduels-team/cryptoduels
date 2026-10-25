# CryptoDuels — Domain Context

> **Status: normative** para terminología · Versión **1.0** · 2026-10-25
>
> Glosario de dominio. La definición canónica de producto está en [`docs/product/SPEC.md`](docs/product/SPEC.md)
> §3; si hay discrepancia, gana el SPEC.

P2P platform on Ronin. Players duel with USDC entry fees; results come from a VRF seed (chance
games) or from player skill (chess, pong).

## Language

### Core Concepts

**Duel**:
A P2P competition between two players with matching USDC entry fees and a winner-takes-most prize pool.
_Avoid_: Match, game, round

**Tier**:
A predefined USDC entry fee level (1, 5, 10, 25, 50, 100) that determines the prize pool magnitude.
_Avoid_: Level, stake, bet amount

**Matchmaking**:
The process of pairing two players from the same game type and tier into a duel via FIFO queue.
_Avoid_: Pairing, matching, queue processing

**Instant Queue**:
When neither player specifies a `gameType`, both land in a shared "instant" bucket (`'instant'` sentinel). A concrete game is resolved ONCE per pair at `tryMatch` time via `pickRandomInstantGame()`. Per-player picking was the root cause of ~67% non-matches (engram #1681).
_Avoid_: Per-player random game pick

**Grace Period**:
After disconnect, a player's queue position is preserved for 15s (in-memory) or configurable TTL (Redis). On reconnect with identical `tierId`+`gameType`, the player restores their original FIFO position. Grace data is persisted only on disconnect; mismatched rejoin (different tier/game) preserves the key for correct rejoin.
_Avoid_: Grace data on voluntary leave

**Timeout Restart on Reconnect**:
When a player reconnects, their queue timeout restarts from zero (full duration). The time spent disconnected does not count toward the timeout. Grace period preserves FIFO position; timeout measures active wait time only. No Redis persistence needed for timeout state.
_Avoid_: Timeout persistence across disconnect, countdown continuation

### Infrastructure

**Operator**:
A hot wallet with `OPERATOR_ROLE`. Since ADR-0022 it is **not** in the normal duel path: it exists
for break-glass (`emergencyCancel`), administration, and as a fallback while player-funded gas is
rolled out. In mainnet it never creates duels nor pays VRF.
_Avoid_: Backend wallet, relayer, bot wallet, "the wallet that creates duels"

**VRF**:
Verifiable Random Function — an on-chain oracle that produces unbiasable random seeds for game outcomes.
_Avoid_: Random number generator, RNG, oracle (too vague)

### Game Types

**Skill Game**:
A game where the outcome depends on player decisions. Currently: Chess and Pong, both active.
_Avoid_: Strategy game, brain game

**VRF Game**:
A game where the outcome is determined by a random seed (e.g., CoinFlip, Dice, HigherLower, RPS).
_Avoid_: Chance game, random game

### Architecture

**Constitution**:
A formal document defining non-negotiable invariants for a module. Each constitution specifies SUTs (Systems Under Test), INV-X properties, and failure modes.
_Avoid_: Spec, contract, invariant doc

**Saga**:
An orchestration pattern for multi-step on-chain flows with compensation (rollback) on failure.
_Avoid_: Workflow, pipeline, flow

### Tooling — Hooks Bridge

**Hooks Bridge**:
Editor-guard system (RETIRED with the OpenCode uninstall on 2026-09-09): a plugin that gated editor commands via TypeScript-based guards. Hook action semantics were `allow` = proceed, `deny` = block (short-circuits), `warn` = continue with note. The runner was intentionally fail-safe — exceptions/timeouts never blocked the editor. Historical reference: `docs/HOOKS-INVENTORY.md`. Equivalent protection in Pi comes from its runtime policy layer plus skill-level guards.

### Matchmaking — Domain Invariants

**Pair Invariant**:
A matched player pair must both be released from `inDuel` when either disconnects. Partner reference in the duel map enables atomic pair release. Never leave an orphaned half-pair.

**Same-Tier Matching** (reemplaza a «Cross-Tier Matching»):
Las colas son estrictamente por `(gameType, tierId)`. **No** existe fallback a tier±1: se retiró del
código y del producto por equidad competitiva (ADR-0014). El campo `crossTier` ya no existe en
ningún tipo. Si alguien documenta o implementa cruce de tiers, está contradiciendo el baseline.
_Avoid_: Cross-tier, adjacent tier, tier fallback, tier+1

### Matchmaking — Multi-Worker

**Matchmaking Channel**:
Single Redis pub/sub channel `cryptoduels:mm:notifications` with typed `type` discriminator. One subscribe, one handler, fewer Redis connections. Consistent with WS message protocol pattern.
_Avoid_: Multiple channels per event type

**Degraded Mode**:
When Redis pub/sub connection fails, the worker enters degraded mode: publish becomes log-only, subscribe becomes no-op. Worker STOPS matchmaking (fail-closed) — divergent state between workers is more dangerous than temporary unavailability. Circuit breaker from resilience-patterns handles the cascade. Auto-recovers on Redis reconnect.
_Avoid_: In-memory Map fallback for cross-worker state, fail-open strategy

**Queue Congestion Alert**:
SLO-based detection: alert when `maxWaitMs > queueTimeout × 0.8` for any tier. Emitted from tick engine, sent only to players in the congested queue. Deduplicated via Redis key with 30s TTL. No depth-based thresholds — SLO violation is the real signal.
_Avoid_: Fixed depth thresholds, separate monitoring loop, broadcast to all players
