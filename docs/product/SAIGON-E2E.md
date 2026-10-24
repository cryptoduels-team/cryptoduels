# Saigon end-to-end: what is actually verified

**Last verified: 2026-10-19** against Saigon (chain id 202601).

This document records only effects observed on chain, each with the transaction
that produced it. Anything not listed here is not proven yet, and the previous
version of this file was deleted because it described a run that never happened.

## 1. The vault stack is deployed and initialized

| Contract | Address | Runtime code | tx |
| --- | --- | --- | --- |
| `GameResolver` | `0x78fa7878daba19f5a731e7031a8efd1f265114a8` | 654 B | `0x63fce6364e50541b20b7bd68571c4cb29e8b42229d8c45f49989877b3d93ed71` |
| `CryptoDuelsVault` implementation | `0x282d61d3ab74315f0bbc37c7d1f6f29126ce284b` | 21,739 B | `0x35f46bff7e8fc6f9a28d256e6dd077c549f59c6c0cec592e2c2889de54c93d18` |
| `CryptoDuelsVault` proxy (ERC1967, initialized) | `0xc1f3f384eb75e1b18e70f9d189e2b14464204e38` | 855 B | `0xd9a48f21f2b531e0fcb02e21f3a3ffe2d77a6a9c8b019d71a17d15b54d12e297` |

Tier 1 = 5 USDC at 8 % and tier 2 = 10 USDC at 5 % are set, and `OPERATOR_ADDRESS`
holds `OPERATOR_ROLE` (read back from the contract, not assumed).

## 2. Deploy mechanics that cost three failed runs

- **Saigon rejects 21 gwei as underpriced.** The network config now uses 100 gwei
  (`contracts/hardhat.config.ts`), fixed in `8f2b8c37`.
- **`hardhat deploy` does not compile first.** `deploy:saigon` now runs
  `pnpm run compile` before `hardhat deploy`, so the artifact always matches
  `viaIR: true`. Without that step a stale 25,129-byte artifact reached the chain
  and failed with `CreateContractSizeLimit`.
- **`assertDeployableBytecode` (new)** refuses to deploy an artifact over the
  EIP-170 limit of 24,576 bytes, naming the size and the fix. It sits next to the
  existing chain guard, so a direct `hardhat deploy --network X` cannot skip it.
- **Storage of the failure:** the first attempt "succeeded" in its report while
  every call targeted `0x81f1cea3…`, an address with **no code**. A receipt status
  of `0x1` proves nothing on its own; every step must also read the code size.

## 3. A real duel through the Ronin VRF: request accepted, no callback

Duel 1 on `0xc1f3…4e38`:

- player A `createDuelIntent(CoinFlip, tier 1)` → `0x63e37837a4b0cb1ffaf448e06c9c4c99d4439ddf6979781cfcf200ab665a9227`
- player B `joinDuel` with **1 RON** → `0x87e3f9a8d78dc04b01f47ecd69d5f4a6683ab06b7b00d7f4ee7dccc3d59a244e`
- escrow read back as exactly 10,000,000 (2 × 5 USDC)
- vault native RON: **0 before and 0 after** — the request fee and the oracle's
  refund never touch the vault
- duel status **ACTIVE** 20 minutes later; the coordinator (`0xa60c…d312`) emitted
  four events in that window and **none of them a fulfilment**

Fee observations that contradict the public documentation:

| Sent as `msg.value` | Result |
| --- | --- |
| 0.02 RON | `joinDuel` reverts (`VRFRequestFailed`) |
| 0.1 RON | `joinDuel` reverts (`VRFRequestFailed`) |
| 1 RON | accepted, request recorded |

The docs estimate ~0.0175 RON. On Saigon after the L2 hardfork that is not enough.
**Medido el 2026-10-20:** el fee real es **0,2043 RON** (service charge de $0,01 →
0,1702 RON + 0,0341 de gas de callback a 31 gwei), 10× la estimación. Desglose en
`ECONOMY.md` → «Coste marginal por duelo».
**Open question:** whether the Saigon oracle fulfils at all right now. This is an
external dependency, so the product needs a monitored SLA plus the on-chain
safety net (`duelExpirationBlocks = 300` = 10 minutes → permissionless expiry and refund).

## 3.1 The safety net, proven on the live vault

Duel 1 above never resolved, so it became the first real test of the expiration
path — the mechanism that protects the player when the oracle goes quiet.

1. `setDuelExpirationBlocks(900)` — `0x1231c0c3bed72d881ecfffe55b9197b518f4ad6971ef48817a9cee93aa76cd5e`
   (the deployed bytecode predates the 300-block default, so its window was still
   7,200; the admin brought it down to the old floor).
2. `expireDuel(1)` called by the **deployer, not a participant** —
   `0x14756cab29c0a5ac1fc383dce93e6a90dbf101baa1348c6b9b21ea1a72aa617c`.

In production nobody calls this by hand: the worker's `DuelReaper` calls `expireDuel`
as soon as the window elapses (see `apps/worker/src/duels/duel-reaper.ts`). The
manual call below proves the on-chain path the reaper depends on.

Read back afterwards: status `EXPIRED`, `totalEscrow` 0, vault RON 0, and both
players back at exactly 6.000000 USDC — a full refund with no fee. Expiration is
permissionless and it works.

The window itself is now a product promise, not a timeout budget: **300 blocks =
10 minutes** at the measured 2.000 s/block (ADR-0021, "Política vigente").

## 4. The money path, proven deterministically

Because the oracle cannot be relied on for a test run, `contracts/scripts/e2e/duel-saigon.ts`
deploys `MockVRFCoordinator` — a **test contract, never shipped** — and a fresh
vault pointed at it, then drives the same storage and the same code through a
complete duel. Latest run:

```
PASS  player A internal balance after deposit: 6000000
PASS  player B internal balance after deposit: 6000000
PASS  escrow holds both entries: 10000000
PASS  duel winner (DuelResolved event): 0xaBBE…cf52
PASS  prize (DuelResolved event): 9200000
PASS  fee (DuelResolved event): 800000
PASS  duel status (2 = RESOLVED): 2
PASS  winner credit (deposit - entry + prize): 10200000
PASS  loser credit (deposit - entry): 1000000
PASS  accumulated fees (whole fee, once per receiver): 800000
PASS  escrow released: 0
PASS  invariant: sum(balances) + fees == USDC.balanceOf(vault): 12000000
PASS  vault native RON before the duel: 0
PASS  vault native RON after settlement: 0
ALL CHECKS PASSED
```

Run it with:

```bash
cd contracts
set -a && . ./.env && . ../.env.integration.saigon.secrets && set +a
PLAYER_A_PRIVATE_KEY=$PRIVATE_KEY_PLAYER_A \
PLAYER_B_PRIVATE_KEY=$PRIVATE_KEY_PLAYER_B \
node --import tsx scripts/e2e/duel-saigon.ts
```

The harness never prints a key and aborts when the chain is not Saigon/mainnet.

## 4.1 The 10-minute SLA, measured on chain

`node --import tsx scripts/e2e/duel-saigon.ts --expiry` runs phase 2: a second
duel is created and the mock coordinator is **never** called, so the duel hangs
exactly like a doomed VRF request. Nobody acts until the deadline.

- stuck duel 2 created at block **56,561,370**; the contract reported a window of
  **300 blocks**, so the deadline was **56,561,670**;
- the script waits, then calls `expireDuel(2)` from the **deployer** — an
  outsider, not a participant — at block **56,561,670**, exactly the deadline;
- result: `EXPIRED`, escrow 0, vault RON 0, and both balances restored to their
  pre-duel values (A 16.200000, B 7.000000) with no fee charged.

So the promise the product makes is the promise the chain enforces: **ten
minutes, then a full refund, executed by anyone**.

## 4.2 The keeper, validated against the real oracle

`contracts/scripts/e2e/keeper-saigon.ts` deploys a vault pointed at the **real**
Ronin coordinator, creates a duel (1 RON, request accepted, no callback — the
stuck case), and then runs the worker's own `DuelReaper` against Saigon. Nobody
touches the duel after it is created.

Latest run (vault `0xdc16bd9698d6e3c8c1176a882722bcd17ce11809`):

- the reaper expired the duel **by itself** at the 300-block deadline — the
  vault reports status `EXPIRED`;
- both players were refunded **4,550,000 (91 % of the 5.00 entry that vault had configured)** — the
  entry fee is kept and the bounty is deducted, exactly as designed;
- the keeper was credited the **100,000 (0.10 USDC) bounty** and paid
  **0.00259 RON** of gas: the refund pays for itself and the platform funds
  nothing;
- escrow back to 0, vault still holding no RON;
- the early-warning alert fired at block 125 with
  `vrf:fulfillment_overdue`, before any money was at risk.

Two defects surfaced only because this ran against the real chain:

1. the reaper swallowed a failed `expireDuel` at **debug** level, so a broken
   keeper looked idle — it now logs `duel:reaper_expire_failed` as an error;
2. the EXPIRED self-heal branch reconciled state but **told nobody**; it now
   sends the same `expired` notification as the normal reap path.

## 5. Not verified yet

- Resolution through the **real** Ronin oracle (blocked by §3).
- ~~Skill-duel settlement on chain~~ — verified in §7: a chess duel between a player
  and the bot settled on chain and emptied the escrow.
- `withdraw` / `withdrawFees` against a live vault.
- Fee split across three distinct receivers: on Saigon `FEE_RON_ADDRESS`,
  `FEE_TREASURY_ADDRESS` and `FEE_OPS_ADDRESS` are all the deployer, so the
  harness reports one receiver and does not assert the 20/20/60 split.
- A duel the worker never saw expiring on its own: the reaper works from the
  duels it observed, so a duel created while the worker was down waits for
  someone to call `expireDuel`. The call is permissionless, but nobody is
  scheduled to make it (§6).


## 6. The deployed stack, verified end to end (2026-10-24)

Everything below was measured against the running system, not a fixture.

### The stack

| Piece | Value |
|---|---|
| Vault proxy | `0x7779d43095d3eee830b77aee9914e340d4253f20` |
| Implementation | `0x5c136410c1e529177921319b55062ddf1fd70385` |
| Worker (Railway) | `https://worker-production-93ca.up.railway.app` |
| Web (Vercel) | `https://cryptoduels.vercel.app` |
| Bot | `0x16D925123bB3eCf5fC07E32A9A33C304895609e9` |

The worker and the web both point at the same vault, and `duels()` returns
twelve fields — the frozen `skillAtMatch` is on chain.

### The full loop, against the deployed worker

`contracts/scripts/e2e/worker-flow-saigon.ts` opens a WebSocket to the running
worker, answers its SIWE challenge with a real signature, joins the queue, and
waits for the bot:

```
[e2e] nonce recibido, firmando SIWE
[e2e] autenticado — 0xaBBE31792BE2403967FF0DA0ee7E5e910D84cf52
[e2e] en cola — tier=1 gameType=3 (ajedrez)
[e2e] duelo encontrado — duelId=2 rival=0x16d925123bb3ecf5fc07e32a9a33c304895609e9

  duel en cadena
    id            2
    tipo          3 (3 = ajedrez)
    tier          1
    importe       1 USDC por lado
    comision      1000 bps (10%) congelada al emparejar
    estado        1 (1 = ACTIVE)
    VRF solicitado no (es de habilidad)
    skillAtMatch  2 (2 = skill, congelado)
```

The commission is `1000 bps` because tier 1 is the 10 % entry, and it was
**frozen at pairing time** — the same contract as `feeBpsAtMatch`. A duel of
skill asked for no randomness, and it carries the classification the contract
froze: `skillAtMatch = 2`.

### The permissionless refund, measured

Duel 1 was left over from a contract-level test and expired through the path
ADR-0021 describes: **any third party** may call `expireDuel` and be paid.

```
antes → totalEscrow 10 USDC | balance A 15 USDC | activeDuelCount 1
expireDuel tx 0x39ebafc6… | status: success
después → totalEscrow 0 USDC
  balance A 19.75 USDC
  balance B 19.75 USDC
  activeDuelCount 0
```

Each player received **4.75 USDC** of the 5.00 entry: the 10 % commission
(0.40 on a 10.00 pot) and the 0.10 USDC expiration bounty are both kept, so a
refund never becomes a free option on the matchmaker. The caller was credited the
bounty. The caller had no role in the vault — a fresh key, funded with 0.3 RON
for gas and nothing else.

### Two production defects this run exposed

1. **The `inDuel` set was never reconciled against the chain.** It is only ever
   added to when a pair is made and removed from when a duel ends, so any entry
   that outlived its duel was permanent: the address could not queue again and
   the bot refused to play (`bot:stale_induel_retries_exhausted`). The
   reconciliation only looked at addresses sitting in a queue, which is why an
   empty queue hid it. Fixed in `a3625d39`; on the next boot the worker logged
   `reconcile:mm:induel_stale_cleared` twice and the bot matched immediately.
2. **A duel the worker never saw is never expired by the worker.** The reaper
   works from its in-memory list, which is populated by the events it observes.
   A duel created while the worker was down — or before it pointed at this
   vault — needs somebody else to call `expireDuel`. The contract allows anyone
   to do it, but in production nobody is scheduled to. Until a keeper runs on a
   schedule, that money waits for a human.

## 7. The keeper, and a skill duel that closed itself (2026-10-24)

### A skill duel was settled on chain

The duel created by the E2E in §6 did not stay open. The bot played it and the
duel was resolved on chain:

```
duel 2
  gameType        3 (chess)
  status          2 (RESOLVED)
  feeBpsAtMatch   1000 (10 %)
  skillAtMatch    2 (skill, frozen at match time)
  totalEscrow     0 — the money left escrow
```

That closes the item §5 used to list as unverified: settlement of a skill duel is
no longer a unit test only. A real chess game between a real player and the bot
produced `resolveSkillDuel` against a live vault, and the escrow emptied.

### The keeper that expires what the reaper cannot see

The reaper works from the duels whose events the worker observed. A duel created
while the worker was down, or before it pointed at this vault, is invisible to it
— which is how duel 1 came to sit ACTIVE for 27 330 blocks with ten USDC inside.

`OrphanDuelKeeper` sweeps the chain instead: read `duelCounter`, walk the most
recent 25, and expire the ones past the window that the reaper does not own. It
runs inside the worker on purpose — expiring needs the operator wallet, the Redis
nonce queue and the RPC circuit breaker, and a second process would race this one
for nonces.

Running in production:

```
keeper:orphan:started      intervalMs=60000 scanWindow=25 hasLock=true
keeper:orphan:scan_complete scanned=2 expired=0 skipped=2 errors=0
```

Both duels on the vault were already closed, so the correct outcome was to skip
both — and it says so with counters instead of staying silent, which is the
difference between a quiet keeper and a dead one.

**Its honest limit.** If the worker is down, so is the keeper. It covers duels the
worker never saw *while it was up*; it does not cover "the worker has been down for
a day". That needs a process outside the worker, and it stays on the open list
rather than being dressed up as done.

## 8. The keeper rescuing a duel nobody else could (2026-10-24)

Section 7 described the keeper running and skipping the duels it found already
closed. That proved it starts and decides; it did not prove it can rescue. This
section is the rescue, forced by making the only condition that produces one.

### How the orphan was made

The worker was stopped (`railway down --service worker`, because the API rejects
`numReplicas: 0`). With the worker down, a duel was created through the intent path
with two real accounts:

```
duel 5   chess · tier 1 · 1 USDC per side · ACTIVE · skillAtMatch 2
created at block 56799314, with nothing else running that could see it
```

That is the case the keeper exists for: a duel whose creation the worker never
observed, so it is not in the worker's duel list and its reaper will never touch it.

### What happened, from the keeper's own log

```
keeper:orphan:scan_complete  scanned=5 expired=0 skipped=5 errors=0     (repeated)
keeper:expired               duelId="5"  tx="0x480ff613ec5600a1d109bae99d3597d388728e7cb16293e74c7a39394624e8b9"
keeper:orphan:scan_complete  scanned=5 expired=1 skipped=4 errors=0
```

It watched the duel tick past the window — 303 blocks against the 300 the contract
requires — and expired it on the first cycle after it became legal. No human, no
manual call.

### Read back from the chain

```
duel 5 status            4 (EXPIRED)
totalEscrow              0 USDC
activeDuelCount          0
inDuel(A) / inDuel(B)    false / false
keeper account balance   0.1 USDC   ← the expiration bounty
```

The two players were refunded, both were released from the duel, and the keeper's
own account collected exactly the 0.10 USDC bounty — the mechanism that makes the
safety net pay for itself.

### The bug this cost, and why it was invisible

The keeper started and exited immediately the first time it ran on its own:
container up, no logs, zero memory. It looked like a crash and was not one. The
cause was `this.interval.unref()` in the keeper: that tells Node the timer is not a
reason to stay alive. Inside the worker the WebSocket server holds the process open,
so it is right there. Standalone there is no server, so the only thing that could
have kept the process running had been told not to.

Railway's own documentation says it plainly — a deployment that is not a
long-running service *"will be run once then exit"*. It was behaving correctly; our
process was leaving. The timer is now configurable, with two tests that pin both
modes (K-13, K-14), because the same line is correct in one context and fatal in the
other and nothing distinguished them.
