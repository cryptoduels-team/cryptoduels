# One entry per player replaces the duel intent: the player pays everything

A duel is created by the player's own transaction, from a per-player entry that locks the stake.
The public order book, the 60-second offer, and the operator's duel-creation transaction all go.

## Context

Measured on 2026-11-16, in this repository and on Saigon:

- **The live lobby already runs on the intent path.** `apps/web/src/lobby/ui/LobbyContentInner.tsx:304`
  mounts `DuelIntentSection`, which calls `createDuelIntent` and `joinDuel`. `LiveMatchmaking` —
  the queue UI the old model was built around — is imported **only by its own tests and helpers**;
  no page or component mounts it.
- **The queue path costs us money and nobody uses it.** `createDuel` is
  `payable onlyRole(OPERATOR_ROLE)` (`contracts/contracts/CryptoDuelsVault.sol:274`) and forwards
  `msg.value` to the VRF coordinator as the randomness fee
  (`_requestRandomness(msg.value, …)`, refund addressed to `msg.sender`). With
  `operatorDuelCreationDisabled == false` on Saigon, that path pays gas **and** the RON fee from our
  wallet for a flow the UI does not offer.
- **`joinDuel` is where the player pays the RON fee, and it works.** Verified on Saigon with two
  real wallets. The intent path is also the only path where the player signs their own transaction.
- **The 60-second TTL is a product cost.** `INTENT_TTL = 60` means a player who is not matched in a
  minute must sign again. That is churn created by the offer-book model, not by the escrow.
- **Refund economics already work and do not change.** `expireDuel` is permissionless, charges the
  same commission a played duel would charge, pays a 0.1 USDC bounty to the caller from the pot,
  clamps the bounty so a misconfiguration cannot brick it, and sends odd wei to the caller. The
  safety net is funded by the player.

## Decision

**D1 — One primitive: the entry.** `enterQueue(tierId, gameType)` locks the tier amount from the
player's balance into escrow and marks them waiting for that tier and game type. `leaveQueue()`
returns the money to the balance and is **never pausable**. The entry has a TTL of 10 minutes and
can be renewed with the same call; the TTL exists so no bug of ours can strand money.

**D2 — The player creates the duel.** `createDuel` becomes permissionless and requires both
players to be waiting for the same tier and game type; it consumes both marks atomically, so a
pair can be created once. The worker keeps deciding *who pairs with whom* — it stops signing.

**D3 — The VRF fee stays paid by the player, at match time.** The creation transaction carries
`msg.value`, exactly as `joinDuel` does today. The fee is **not** prepaid into the vault: holding RON
while a player waits would break the `vault never retains RON` invariant that
`contracts/test/invariants/native-and-escrow.test.ts` pins, and that invariant is what keeps RON from
being trapped.

**D4 — The intent functions are deleted.** `createDuelIntent`, `joinDuel` and `cancelDuelIntent`
disappear, along with their storage in a later storage-safe upgrade (fields emptied, gap preserved).
The dead queue UI (`LiveMatchmaking` and its hook chain) is deleted with them.

**D5 — Entry is anonymous.** There is no browsable list of open offers and no "join this specific
intent" step. The player expresses a tier and a game, and the matcher pairs two compatible entries.

## Consequences

- **Positive**: every transaction that moves money is signed by a player. No RON is fronted for gas
  or for randomness on the normal path. No 60-second re-signing. One door in the UI instead of two.
- **Negative**: a duel still needs **two** signatures — each player authorizing their own stake —
  because that is what makes it their payment. A contract upgrade with storage-layout work. The web
  flow is rewritten, and the tests that pin the old UI go with it.
- **Risk accepted and named**: the worker still chooses the pairing (Redis), so a compromised
  worker can pair any two waiting players of the same tier. That is true today; this decision does
  not worsen it and does not fix it. Fixing it means verifiable randomness over the pairing, which
  is a separate decision.
- **Residual human dependency**: the standalone keeper still needs a small RON float to submit
  `expireDuel`, and it earns the 0.1 USDC bounty. Anyone with RON can do the same. We do not lose
  money there; we front it and are paid.

## Alternatives considered

| Alternative | Why not |
|---|---|
| Keep intents as they are and only close the operator path | Leaves two product concepts for one act, and keeps the 60-second churn |
| Keep the queue path and delete intents | The queue path is the one that pays gas and the RON fee from our wallet, and its UI is already dead code |
| Prepay the RON fee at entry, held by the vault | Breaks the `vault never retains RON` invariant and creates a new way to strand RON |
| A paymaster or ERC-4337 so "nobody" pays | A paymaster is somebody paying; it moves the cost to us and hides it |

## References

- `docs/adr/0020-permissionless-duel-creation.md` — the two-phase creation this supersedes on the
  payment side.
- `docs/adr/0022-player-pays-vrf.md` — who pays for randomness.
- `docs/adr/0033-chance-duel-resolution-single-owner.md` — the settle ladder the entry must not disturb.
- `odd/tasks/queue-entry-payments.md` — the slices and their acceptance criteria.
