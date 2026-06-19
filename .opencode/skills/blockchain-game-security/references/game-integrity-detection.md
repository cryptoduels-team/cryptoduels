# Game Integrity Detection — VRF Fairness, Collusion, Self-Match, Disconnect, Bot Farming

> Detección y heurísticas para integridad de juego en CryptoDuels. NO son rules de PR review (esas viven en SKILL.md §6c GAME-1..6). Estos son modelos de defensa, fórmulas matemáticas, tablas de controles operacionales y thresholds.

---

## VRF Fairness Guarantees

- **Ronin VRF**: validator cannot choose seed (deterministic from block hash + request nonce)
- **Unpredictable**: nobody can predict seed before callback (commit-reveal by VRF coordinator)
- **Deterministic**: `interpretResult` MUST be deterministic — same seed + same players = same winner ALWAYS
- **Statistical**: over 1000 duels, player1 win rate should converge to 50% +/- 3%

### Game formulas (all computed on-chain in `GameResolver.resolve()`)

- Coin Flip: `seed % 2` → 0=P1, 1=P2
- Dice: `(seed % 6) + 1` vs `((seed >> 8) % 6) + 1`, tiebreaker `(seed >> 16) % 2`
- Higher/Lower: `(seed % 100) + 1` vs `((seed >> 8) % 100) + 1`, tiebreaker `(seed >> 16) % 2`

### Modulo bias

`seed % N` over `uint256` has bias ~10^-77 for N < 2^128 — negligible. Dice (N=6) divides 2^256 evenly enough. Anti-pattern: using modulo for non-power-of-2 ranges where N is large (not applicable to our games).

---

## Collusion and Win Trading Detection

| Control | Implementation | Threshold |
|---------|---------------|-----------|
| Pair tracking | Redis sorted set `collu:{addrA}:{addrB}` with INCR + 24h TTL | Alert at 3+ matches in 24h with >80% one-sided |
| Random matchmaking | Shuffle queue, NOT FIFO | Never match same pair twice in a row |
| Post-MVP anomaly | Isolation Forest on (address, win_rate, opponent_diversity, time_pattern) | Flag for manual review |

**Key rule**: Matchmaking MUST be randomized. FIFO queues allow coordinated queue timing for guaranteed pair matching.

---

## Self-Match Prevention

**On-chain**: `require(player1 != player2)` in `createDuel` — absolute guarantee, cannot be bypassed.

**Off-chain**: Mutex per player + `inDuel` check before queue join. A player already in queue or in a duel cannot join again.

**Economic**: Fees make self-matching unprofitable. Both sides pay the fee, so the net result is always a loss:
`loss = 2 * entryAmount * feeBps / 10000` per self-match.

### Post-MVP heuristics

- IP-based detection: flag if same IP queues for same tier within short window
- Deposit age requirements: require deposit to be N blocks old before first duel (prevents sybil flash-deposit patterns)

---

## Disconnect Abuse Prevention

- Duel is **IRREVERSIBLE** once VRF request is sent (`vrfRequestId != 0`).
- **Disconnect during VRF wait**: Worker resolves normally, credits winner. Disconnected player sees result on reconnect via balance sync.
- **Disconnect during matchmaking**: Grace period (5s), then remove from queue. No penalty.
- **Anti-pattern**: Allowing cancel after VRF request — this MUST be blocked (see defi-security VRF Front-Running Prevention).

---

## Bot Farming Detection

| Control | Threshold | Action |
|---------|-----------|--------|
| Duel rate limit | Max 10 duels/hour per address | Reject queue join, notify player |
| Concurrent queue joins | Max 3 per IP | Block additional joins from that IP |
| Win rate anomaly | >3 sigma deviation over 50+ duels | Flag for manual review |
| Minimum deposit age | N blocks before first duel eligible | Prevents flash-deposit-play-withdraw |

Statistical detection is post-MVP. Rate limits and deposit age are implementable at launch.
