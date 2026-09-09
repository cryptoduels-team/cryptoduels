# Game State Sync Protocol

CryptoDuels has TWO sync models depending on game type. The transport (WS) is the same; what changes is the message cadence and authority model.

## VRF Games (Coin Flip, Dice, Higher/Lower) — No Real-Time Sync

No bidirectional game state needed. Flow is purely event-driven from on-chain VRF callback:

```
Client → Server: { type: "join_queue", gameType: 0, tierId: 1 }
Server → Client: { type: "match_found", duelId, opponent }
Server → Client: { type: "duel_resolving", duelId }     // VRF requested
Server → Client: { type: "duel_resolved", correlationId, duelId, winner, seed, gameType }  // exactly-once via ACK
```

Animation is cosmetic — the result is already determined on-chain before the client even starts animating. The client SHOULD verify the WS notification against the on-chain `DuelResolved` event before crediting UI (see `game-result-verification` skill).

**Why not stream state**: VRF games have no intermediate state. The contract emits the resolved event in a single transaction; intermediate "rolling" or "flipping" UI is purely cosmetic and based on `seed` (deterministic).

---

## Skill Games (Pong, Chess) — Real-Time Bidirectional Sync

| Direction | Message | Rate |
|-----------|---------|------|
| Client → Server | `{ type: "game:input", payload: { action: "move_paddle", y: 150, seq: 42, t: 1234567890 } }` | Up to 60/sec |
| Server → Client | `{ type: "game:state", payload: { ball: {x,y,vx,vy}, paddles: [{y},{y}], score: [3,2], tick: 1200 } }` | 20Hz (every 50ms) |
| Server → Client | `{ type: "game:end", correlationId, payload: { winner, replayHash, finalScore } }` | Exactly-once via ACK |

**State authority**: Server sends authoritative state. Client interpolates between updates for smooth rendering. Client prediction is optional (for responsiveness) but **server state always wins on conflict**.

### Sequence numbers and timestamps

- `seq` (monotonic int per client) — allows the server to drop late/replayed inputs and reconstruct the input timeline for the post-game replay log
- `t` (client wall clock, ms) — useful for rough latency estimation, NOT trusted (clients can lie)
- `tick` (server-side game tick counter) — authoritative time for state snapshots

### Bandwidth budget per skill game

- Server → Client: 20Hz × ~150 bytes JSON ≈ 3 KB/s per player
- Client → Server: 60Hz × ~50 bytes ≈ 3 KB/s per player
- Total per player: ~6 KB/s (~30 KB/s for 5 concurrent skill games × 2 players)

For Pong/Chess at MVP scale (≤100 concurrent skill games), this fits comfortably under any Railway egress tier.

### Anti-patterns

- **Client-authoritative state** ("I scored a point") — NEVER accept outcome claims from client
- **Sending full state at 60Hz** — use 20Hz with client interpolation; 60Hz is unnecessary for human reaction time and burns bandwidth
- **No sequence numbers on inputs** — makes replay log reconstruction impossible, breaks dispute resolution
- **Streaming state pre-auth** — only stream `game:state` after the player is in an active duel and authenticated

### Compression for skill game state

Even with the global `perMessageDeflate: false` rule (CRIME defense), skill game state messages contain NO secrets — only positions and scores. **Still keep compression off**: the messages are small (<200 bytes) so compression saves nothing, and adding deflate per-connection adds CPU + memory overhead during high tick-rate broadcasts. If state messages grow significantly (e.g., chess with full FEN history per tick), reconsider compression on a per-route basis with a dedicated `WebSocketServer` instance for skill game state.

---

## Cross-references

- `blockchain-game-security` skill §6 Hybrid Resolution Model — how skill game results reach the contract (signed result attestation by both players, server timeout fallback)
- `add-game` skill §10 Skill Game Security Checklist — input validation rules per game type
- `game-result-verification` skill — client-side cross-check against on-chain events for VRF games
- `chess-anti-cheat` skill — Stockfish post-game analysis, multi-game flagging
- `state-machine-patterns` skill — worker mirror of duel state, transitions
