# Matchmaking stays off-chain; the money commitment moves on-chain per player

The queue and the pairing decision live in Redis and never touch the chain; the
two transactions that lock the duel are signed by the two players, at the moment
they are paired, instead of by the operator.

## Context

`MATCHMAKING-CONSTITUTION.md` v2 fixed eight properties and, in its §13 decision
log, chose an **operator hot wallet** over client-side signing: the operator
signed `createDuel` after the queue paired two players. That choice is annotated
there as revisitable once account abstraction matured on Ronin, and it is now
superseded by ADR-0022, which makes duel creation permissionless and player
funded: `createDuelIntent` locks the creator's escrow, `joinDuel` locks the
second player's, and the vault never holds RON
(`contracts/contracts/CryptoDuelsVaultIntents.sol`).

Removing the operator leaves one question open, and it is the one this record
answers: with two-player signing, does the **queue** move on-chain too?

The contract cannot answer that question on its own. It exposes
`getOpenIntentCount(address)` and `readDuelIntent(intentId)`, but no enumeration:
there is no way to ask a contract for "every open intent". A client that wanted
to find an opponent by reading the chain would have to scan every
`DuelIntentCreated` log, which at the target scale — thousands of daily players,
thousands concurrent at peak — is a hammer against the RPC endpoint and a
non-starter for a 60-second flow.

Two further facts constrain the answer. `joinDuel` emits `DuelCreated` in
addition to `DuelIntentConsumed` (`CryptoDuelsVaultIntents.sol:216`), so the
constitution's property #7 — the confirmed on-chain `DuelCreated` is the only
canonical signal that a duel exists — survives unchanged. And the constitution's
property #1 fixes **strict FIFO**: no skill-based widening, no priority boost.
Any pairing design must respect both.

## Decision

We will keep the queue and the pairing decision **off-chain, in Redis**, and move
only the money commitment on-chain, per player:

1. A player joins the queue with a WebSocket connection and an authenticated
   session. No transaction, no gas, no wallet prompt.
2. The pairing decision stays where the constitution put it: a Redis sorted set
   per `(tierId, gameType)`, popped atomically, strict FIFO. The queue never
   stores an intent id, because no intent exists yet.
3. When two players are paired, the matchmaker designates the **longest-waiting**
   player as the creator and tells both to commit: the creator calls
   `createDuelIntent`, the other calls `joinDuel`. Each pays their own gas and
   their own VRF fee, which is ADR-0022 applied to the matchmaking path.
4. The duel exists only when `DuelCreated` confirms. Before that, everything is
   revertible; property #7 is untouched.
5. If the second player does not confirm within the intent TTL, the intent
   expires, the creator's escrow returns in full, and both return to the queue —
   the creator at the front, having already paid for the failed attempt.

This decision covers the queue and pairing layer. It does not change how a duel
resolves (VRF or skill engine), and it does not change the vault.

## Consequences

- **Positive**: joining a queue costs nothing, so the flow matches what players
  expect from any game; the platform stops paying gas and VRF for every duel
  (measured before this change: 0.2190 RON ≈ $0.0127 per duel at 2000 duels/day,
  ≈ $25/day); no operator key sits in the backend deciding when money moves; and
  the pairing path stays a millisecond-scale Redis operation that scales
  horizontally.
- **Negative**: pairing becomes a three-step dance (pair → two signatures →
  confirm) with a real race window, so the product needs an honest "waiting for
  your opponent to confirm" state; a player who is paired and does not sign
  wastes the other player's gas, even though never their escrow; and the flow now
  depends on both players' wallets being reachable at pairing time, which is a
  weaker liveness guarantee than one operator transaction.
- **Trade-off**: we accept two signatures and a short-lived failure window in
  exchange for zero platform gas, no operator custody, and a queue that stays
  off-chain at any scale.

## Alternatives considered

- **Queue on-chain (intents are the queue)**: rejected — every player pays gas to
  wait, intents expire by the thousand, and the contract offers no enumeration,
  so pairing would still need an off-chain index on top.
- **Client scans `DuelIntentCreated` to find an opponent**: rejected — unbounded
  log scanning per player, and it cannot work at thousands of concurrent players.
- **Keep the operator as the signer**: rejected — it is the status quo that
  ADR-0022 already retired, and it keeps a key in the backend whose compromise
  moves player money.
- **Signed off-chain intents relayed by a paymaster (ERC-4337)**: deferred, not
  rejected. It removes the two wallet prompts, but it needs a bundler and a
  paymaster whose funding model must still satisfy ADR-0022 ("the platform never
  spends crypto"). This is the intended phase-3 path once the two-signature flow
  is proven on Saigon.

## Affects

`docs/product/PRE-MAINNET-CHECKLIST.md` items **A20** (player-signed intents,
T4-T7) and **A21** (vault never holds RON). `MATCHMAKING-CONSTITUTION.md` v3
records the same decision from the domain side. No contract change: this record
describes how existing contract surface is used.
