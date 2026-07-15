# CryptoDuels — Domain Context

P2P skill games platform on Ronin blockchain. Players duel with USDC entry fees, results determined by VRF (random) or player skill (chess).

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

### Infrastructure

**Operator**:
A hot wallet that executes on-chain transactions (createDuel, resolveDuel) on behalf of players.
_Avoid_: Backend wallet, relayer, bot wallet

**VRF**:
Verifiable Random Function — an on-chain oracle that produces unbiasable random seeds for game outcomes.
_Avoid_: Random number generator, RNG, oracle (too vague)

### Game Types

**Skill Game**:
A game where the outcome depends on player decisions (e.g., chess). Currently: Chess.
_Avoid_: Strategy game, brain game

**VRF Game**:
A game where the outcome is determined by a random seed (e.g., CoinFlip, Dice, HigherLower).
_Avoid_: Chance game, random game

### Architecture

**Constitution**:
A formal document defining non-negotiable invariants for a module. Each constitution specifies SUTs (Systems Under Test), INV-X properties, and failure modes.
_Avoid_: Spec, contract, invariant doc

**Saga**:
An orchestration pattern for multi-step on-chain flows with compensation (rollback) on failure.
_Avoid_: Workflow, pipeline, flow
