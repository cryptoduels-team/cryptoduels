---
name: chess-anti-cheat
description: Chess cheating detection and prevention for CryptoDuels — engine detection, timing analysis, Stockfish post-game, multi-game flagging, false positive management
triggers: chess, anti-cheat, cheating, engine detection, Stockfish, ACPL, timing analysis, fair play, centipawn loss, engine correlation
---

> Verificado: 2026-04-02. chess.js 1.4 + react-chessboard 5.10 vigentes. Patrones anti-cheat evergreen.

# Chess Anti-Cheat — CryptoDuels

## Threat Model

### Engine Assistance (Threat #1)
- Stockfish WASM in browser web worker — VERY HIGH feasibility
- Browser extensions analyzing positions — VERY HIGH feasibility
- Second device with engine — HIGH, UNDETECTABLE by tech
- WS interception replacing moves — MEDIUM-HIGH
- Bot automation — MEDIUM

### Timing Manipulation
- Clock tampering — LOW (server authoritative)
- Artificial latency — LOW (RTT baseline detection)

### Collusion
- Two wallets same player (wash trading) — MEDIUM
- Screen sharing with coach — MEDIUM, undetectable

## Detection Metrics

### ACPL (Average Centipawn Loss)
- Measures average loss per move vs Stockfish optimal
- 0.98 correlation with Elo rating
- ACPL < 15 sustained = suspicious
- STDCPL (variance) near zero = engine signature

### Engine Move Correlation (EMC)
- Top-1 match > 90% sustained = almost impossible for human
- Top-3 match > 95% sustained = highly suspicious
- Weight more in complex positions (many legal moves)

### Timing Signatures
- Coefficient of Variation (CV) of move times
- CV < 0.15 with > 15 moves in varied positions = flag
- Humans: CV between 0.3 and 1.5
- Correlation between position complexity and think time

## Implementation Phases

### Phase 1 — MVP (catches ~70% obvious cheaters)
1. Server authoritative (chess.js) — DONE
2. Server-side clock — DONE
3. CSP: worker-src 'self', script-src 'self' with nonce
4. Move timing CV check post-game
5. Replay hash on-chain — DESIGNED
6. WS rate limiting for chess moves

### Phase 2 — Post-launch (catches ~85%)
7. Stockfish post-game analysis (depth 18, ACPL/STDCPL/EMC)
8. Multi-game flagging (Redis score per wallet)
9. Rating system (Elo/Glicko) — performance vs rating check
10. Anti-collusion (repeated wallet pairs)
11. Appeal process

### Phase 3 — Scale (catches ~95%)
12. Client-side telemetry (mouse events, tab visibility)
13. Complexity-weighted timing correlation
14. ML classifier (random forest on features)

## False Positive Management (CRITICAL with real money)

### Principles
- NEVER auto-ban from single game — always multi-game
- High z-score threshold (FIDE uses 4.5 = 1 in 300,000)
- Escalating sanctions: flag → restrict → suspend → ban
- Deposited funds NEVER confiscated. withdraw() always available
- Replay available to sanctioned player. Transparency.
- Appeal process from day 1

### Sanction Levels
| Score | Action | Funds |
|-------|--------|-------|
| 10-15 | Increased monitoring | Intact |
| 15-20 | Low tiers only | Intact, can withdraw |
| >20 | Cannot play chess | Intact, can withdraw |
| Confirmed | Cannot play anything | **Always can withdraw** |

## Anti-patterns
- NEVER confiscate funds based on anti-cheat flags
- NEVER ban based on single game performance
- NEVER trust client-side timestamps for clock
- NEVER trust client-side anti-cheat (CSP is defense-in-depth, not solution)
- NEVER shadowban with real money at stake

## Code Patterns

### Timing Analysis (Worker)
```typescript
interface MoveRecord {
  fen: string;
  move: string;
  serverTimestamp: number;
  legalMoveCount: number;
}

function timingCV(moves: MoveRecord[]): number {
  const times = moves.slice(1).map((m, i) => m.serverTimestamp - moves[i].serverTimestamp);
  const mean = times.reduce((a, b) => a + b, 0) / times.length;
  const std = Math.sqrt(times.reduce((a, t) => a + (t - mean) ** 2, 0) / times.length);
  return std / mean;
}
// CV < 0.15 = suspicious
```

### Multi-game Score (Redis)
```
Key: anticheat:score:{walletAddress}
Suspicious game: +3 points
Normal game: -0.5 points
Score > 10: FLAG
Score > 20: AUTO-RESTRICT
Decay: multiply by 0.95 per day without games
```
