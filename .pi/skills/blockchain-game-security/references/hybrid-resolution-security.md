# Hybrid Resolution Security — Deep Dive

## Two Contract Resolution Paths

CryptoDuels has TWO distinct resolution flows in the Vault contract:

### Path 1: VRF (Trustless) — Coin Flip, Dice, Higher/Lower

```
Player joins queue → Matched → Worker calls createDuel() →
Contract requests VRF → Ronin VRF callback → _fulfillRandomSeed() →
GameResolver.resolve(gameType, seed) ON-CHAIN → Winner calculated →
Escrow distributed → DuelResolved event emitted
```

**Security properties:**
- Worker has ZERO influence on the result — it only observes the `DuelResolved` event
- `GameResolver.resolve()` is a `pure` function — deterministic, no storage access
- VRF seed is unpredictable before callback (Ronin VRF commit-reveal by coordinator)
- Even the operator cannot manipulate the outcome — the seed determines the winner
- The entire resolution is atomic in a single transaction

**Anti-pattern — NEVER do this:**
```solidity
// BAD: Worker resolves VRF games off-chain and submits result
function resolveVrfDuel(uint256 duelId, address winner) external onlyOperator { ... }
// This defeats the entire purpose of VRF — the operator could submit any winner
```

### Path 2: Skill Games (Operator-Submitted) — Pong, Chess (future)

```
Player joins queue → Matched → Worker calls createDuel() →
Real-time game played via WS → Worker determines winner from game state →
Worker calls resolveSkillDuel(duelId, winner, replayHash) →
Contract stores replayHash, distributes escrow → SkillDuelResolved event →
10-minute dispute window starts
```

**Contract interface:**
```solidity
function resolveSkillDuel(
    uint256 duelId,
    address winner,
    bytes32 replayHash  // keccak256 of the full replay log
) external onlyOperator;

function disputeSkillDuel(
    uint256 duelId,
    bytes calldata replayLog  // raw replay data
) external;
// Anyone can call — contract verifies keccak256(replayLog) == storedReplayHash
// If hash matches, flags duel for admin review
```

**Security properties:**
- Worker IS the authority for game outcome — this requires trust in the operator
- Replay hash on-chain provides verifiability — anyone can reconstruct the game
- Dispute window (10 min) allows challenges before funds are final
- Replay log contains ALL inputs with timestamps — full game reconstruction

## VRF Fairness — Statistical Verification

For VRF games, fairness is mathematically guaranteed but should be monitored:

### Monitoring Queries (post-MVP)
```sql
-- Player1 win rate should converge to 50% over large samples
SELECT
  game_type,
  COUNT(*) as total_duels,
  SUM(CASE WHEN winner = player1 THEN 1 ELSE 0 END) as p1_wins,
  ROUND(SUM(CASE WHEN winner = player1 THEN 1 ELSE 0 END)::numeric / COUNT(*), 4) as p1_win_rate
FROM duels
WHERE status = 'RESOLVED' AND resolution_type = 'VRF'
GROUP BY game_type
HAVING COUNT(*) > 1000;
-- Expected: p1_win_rate between 0.47 and 0.53 (50% +/- 3%)
```

### Modulo Bias Analysis

| Game | Formula | Range N | Bias (2^256 mod N) | Practical impact |
|------|---------|---------|-------------------|------------------|
| Coin Flip | `seed % 2` | 2 | 0 (power of 2) | None |
| Dice | `seed % 6` | 6 | ~10^-77 | Negligible |
| Higher/Lower | `seed % 100` | 100 | ~10^-75 | Negligible |

For any game where N < 2^128, modulo bias is astronomically small and not exploitable.

## Collusion Detection — Implementation Detail

### Redis Key Structure
```
collu:{normalize(addrA, addrB)}  — sorted set
  member: timestamp
  score: timestamp (for ZRANGEBYSCORE cleanup)
```

Where `normalize(a, b)` = lexicographic sort so `collu:0xAAA:0xBBB` == `collu:0xBBB:0xAAA`.

### Detection Logic (Worker)
```typescript
async function checkCollusion(player1: string, player2: string): Promise<boolean> {
  const key = `collu:${normalizeAddressPair(player1, player2)}`;
  const now = Date.now();
  const windowStart = now - 24 * 60 * 60 * 1000; // 24h

  // Count matches in window
  const count = await redis.zcount(key, windowStart, now);

  if (count >= 2) {
    // This would be their 3rd match — check win distribution
    const matches = await redis.zrangebyscore(key, windowStart, now);
    // If >80% one-sided, alert
    return true; // block match
  }

  // Record this match
  await redis.zadd(key, now, `${now}`);
  await redis.expire(key, 86400); // 24h TTL

  return false;
}
```

### Post-MVP: Isolation Forest
- Features: `(address, win_rate, opponent_diversity_score, avg_time_between_duels, tier_distribution)`
- Train on first 10k duels, retrain weekly
- Flag addresses with anomaly score > threshold for manual review
- Do NOT auto-ban — false positives lose users
