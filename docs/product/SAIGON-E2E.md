# Saigon end-to-end: what is actually verified

> **Clase: R (recetario)** · **Status: historical** · Versión **1.2** · 2026-10-27
>
> Registro de una ejecución concreta en un vault ya retirado (`0xc1f3…`). El stack canónico vigente está en `ENVIRONMENTS.md`. No usar sus direcciones ni sus tiers (5 USDC @ 8 %) como configuración actual.
>
> **Flujo superseded:** esta ejecución documenta el camino de intents (createDuelIntent →
> joinDuel), retirado por ADR-0036. Se conserva como registro histórico de transacciones reales.

> **Clase R e histórico:** los pasos se Quitaron de una ejecución que ya no es reproducible — el
> vault que usaron está retirado. Se conserva para interpretar el historial de transacciones. La
> clasificación está definida en [`docs/README.md`](../README.md).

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

Tier 1 = 5 USDC at 8 % and tier 2 = 10 USDC at 5 % were set (historical — vault `0xc1f3…` is no longer the active vault). `OPERATOR_ADDRESS`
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

## 9. The RPC that refuses ranges, and the test numbers that had gone stale (2026-10-25)

Measured with a bisection against both Saigon endpoints this project uses:

| Range requested (`fromBlock`..`toBlock`, inclusive) | Answer |
| --- | --- |
| 199 blocks of span (200 blocks inclusive) | accepted |
| 200 blocks of span (201 inclusive) | `-32602 Invalid params` |
| 500, 2000, 5000 | refused |

The provider documents this as ordinary practice rather than a fault: Chainstack's
`eth_getLogs` guidance (modified 2026-09-27) states ranges are capped, that some chains
enforce a hard client-level limit and return an error past it, and that the answer is
pagination; Blockmachine documents over-range requests refused with `-32602` before
routing; the Geth/BSC lineage Ronin is forked from implements a range limit that
returns that same code. So `-32602` on a log query means *your range is too wide*, and
it reads like a library bug — viem was retrying a request the endpoint would never
accept.

**Who was broken.** The worker's `block-sweeper.ts` already chunked correctly
(`end = current + chunkSize - 1n`, `CHUNK_SIZE = 200`): read before "fixing" it, and it
was fine. The frontend was not: `useDuelResultVerification` polled a 2,000-block
lookback — exactly the fallback that exists for the moment a WS notification was missed,
so every poll was refused — and `useDuelOnChainResolver` scanned
`createdBlock..latest`, meaning any duel older than ~200 blocks could never verify.
`fetchContractEventsChunks` in `@cryptoduels/shared/lib/rpc-log-range` is now the one
implementation, used by the browser, the harness and (as the pattern) the worker, because
the constraint belongs to the provider and not to any one app.

**Cost, measured.** Polling a live duel used to be 12 requests per poll (120 per
verification). The duel's own resolvable window is now read from the contract
(`duels(id)[6]` plus `duelExpirationBlocks()`), which is where the answer can possibly
be: 2 requests per poll, 20 per verification, and one poll covers a duel's whole
lifetime. When the window cannot be read the fallback deliberately scans wide rather
than narrow: losing the event that decides a prize costs more than the requests.

**A design error of mine, caught by tests before it shipped.** The first version kept a
cursor that only walked backwards, declaring the window exhausted after one pass — so a
duel resolving late fell outside every range it would ever ask for again. That is the
normal case for a real VRF callback. Removed; SW-7 pins it.

## 10. The harness and the specs were asserting numbers nobody uses (2026-10-25)

Two defects found while chasing what looked like an application failure.

**The wait loops were the widest offenders.** `waitForDuelResolvedSaigon` polled
`createdBlock .. 'latest'`, and a VRF callback can legally land 300 blocks after
creation: the harness could never see a slow resolution, and a refused range is
indistinguishable from "the event never happened", so the next investigation would have
started with the contract. `grep "toBlock: 'latest'"` across `e2e-integration` is now
empty. Worth recording honestly: my first pass fixed `waitForDuelResolved` in
`chain-actions.ts`, which the *non*-Saigon specs use. The failing call was
`duel-actions.saigon.ts`. I reported the migration complete on the strength of the wrong
file and the next run failed identically.

**The specs pinned a fee the vault no longer charges.** Three Saigon specs declared
`TIER_FEE_BPS = 500` (5 %) with a comment saying so. Measured on chain the same day:
tier 1 is 1 USDC at **1000 bps**, matching `packages/shared/src/constants/tiers.ts`. The
prize assertions were comparing the contract against a stale number and would have
failed on any duel that resolved. `fixtures/saigon-tier.ts` now derives entry, fee, pot,
expected fee and expected prize from `TIERS`.

Why that survived: `apps/web/e2e-integration/` is excluded from biome and sits outside
this workspace's test include — nothing looks at those files. The guard is
`src/test/e2e-tier-constants.test.ts`, inside the include CI runs, and it forbids
literal money in a Saigon spec. Proof it bites: with one spec still hardcoded it named
exactly that file, and went green when it was converted.

## 11. The browser E2E cannot point at the deployed worker (2026-10-25)

`06-pong-duel` — the spec that actually drives the UI — got as far as both players
connecting, then failed waiting for `¡oponente encontrado!`. The deployed worker's log
says why: `auth:failed reason="verification_failed"`.

The cause is correct behaviour. The worker's SIWE domain allowlist defaults to
`cryptoduels.gg,www.cryptoduels.gg,preview.cryptoduels.gg` (exact hosts, no
wildcards); a local dev server signs `localhost:3000`, so
`domainValid` is false. The harness sets `SIWE_DOMAINS=localhost:3000` for the worker it
starts itself (that fix is recorded as `saigon-e2e/matchmaking-siwe-domains`), which is
why this path works locally and cannot work against the deployed service. Adding
`localhost:3000` to the deployed worker to make a test pass was considered and rejected:
it weakens the production configuration to satisfy a harness.

Consequence and status: the browser E2E must run against the harness's local worker.
Doing that revealed the local worker never reaches `/healthz` inside the harness's 60 s
budget, so the run aborts at setup. That is the open item, not a product defect.

## 12. Duel 9: the refund path fired as designed, the oracle did not answer (2026-10-25)

Duel 9 (coin flip, tier 1, 1 USDC per side, created at block 56828577) never received a
VRF callback. The harness waited 540 s and reported it unresolved; the worker's own
`vrf:fulfillment_overdue` lines tracked it to block ~128. In the block where the duel
expired, the vault emitted `FeesAccumulated`, `DuelExpired` and `DuelRefunded`, and
`duels(9).status` is 4 (EXPIRED). The player's money went back the way ADR-0021 says it
should, without anyone's help — that part is now proven on a third duel.

Not proven: why the callback never came. The coordinator emitted events in the creation
block, so a request went out; the strongest hypothesis is that the VRF subscription
still lists the old vault as its consumer and the new proxy was never added. That is the
next thing to check, and until it does, **chance games on `0x7779…3f20` resolve into the
refund path rather than into a result**. Skill games are unaffected — chess and pong
close by the winner's claim, which was verified separately.

**A provider behaviour worth knowing**, found in the same investigation: asking the
public Saigon RPC for logs with a `topics: [DuelResolved topic0]` filter over a 20,000
block window returned 34 logs that did not match that topic0 — decoding gave
`DuelExpired`, `DuelRefunded` and `FeesAccumulated` instead. A topic filter on this
endpoint is not something to trust. Validate the topic0 locally (viem's `parseEventLogs`
does) before drawing any conclusion from a log query; my first reading of "34 duel
resolutions on a 9-duel vault" was this, and it was wrong.

## 13. Pairing by intent on Saigon, checked 2026-10-22

> Incorporada en la rama `docs/saigon-real-status` (#1519) y anadida aqui al fusionar contra
> un `main` que ya tenia las secciones 6 a 12; renumerada por eso. Correcciones aplicadas al
> fusionar: los huecos que el PR original dejó vacíos se rellenan solo con valores medidos,
> y la fila de juegos de habilidad lleva la corrección posterior fechada.

The pairing work (ADR-0026) moves the money commitment to the players. This section records
what was measured against the testnet vault `0xc36fb6069f7104447553415d73b25eb9ffde3cac`
—the default of `pairing-intents-saigon.ts`, and an address that still answers with 855 bytes
of proxy code on Saigon (re-checked 2026-10-27; the proxy registered in `ENVIRONMENTS.md`
today is `0x7779d43095d3eee830b77aee9914e340d4253f20`)—and what blocks a full run.

**Accounts and funds are not the problem.** Measured at block 56 712 213:

| Account | Address | RON | USDC |
| --- | --- | --- | --- |
| player A | *(dirección no registrada en la medición original)* | 1.892 | 199 653 (0.1997) |
| player B | *(dirección no registrada en la medición original)* | 0.103 | 199 699 (0.1997) |

> **Corrección fechada (2026-10-27).** La frase siguiente no sigue de la propia tabla de esta
> sección: 0.1997 USDC por jugador no llega a un tier de 5 USDC. §14, medido el mismo día con
> otra pareja de cuentas, encontró **0 USDC** en ambas y ese sí era el bloqueo. El estado de
> fondos de 2026-10-22 debe leerse como **no resuelto aquí**; la financiación posterior la
> hace el script actual de intents («funds the two players»).

Both hold enough for a tier-1 duel (5 USDC) many times over. The vault’s USDC is
`0x067FBFf8990c58Ab90BaE3c97241C5d736053F77`.

**The real blocker at measurement time was the contract, by design.** `_validateGameType`
accepted only **0, 1, 2 and 5** — CoinFlip, Dice, HigherLower, RockPaperScissors. Every one of
those is a chance game, so every intent needs the VRF coordinator, which on Saigon does not
fulfil (see §3).

Chess (3) and Pong (4) were **rejected with `InvalidGameType(gameType)`**, measured with
`scripts/e2e/pairing-intents-saigon.ts`.

> **Corrección fechada (2026-10-27).** Posterior a esta medición, `main` admitió juegos de
> habilidad en el path de intents leyendo la lista de la config del admin (`isSkillGameType`
> en `contracts/contracts/CryptoDuelsVaultIntents.sol:44`, PR #1521) y la cadena devuelve
> `isSkillGameType(4) = true` (ENVIRONMENTS 2026-10-26). La tabla de abajo refleja lo
> medido el 2026-10-22 y hay que re-medirla contra el proxy registrado hoy.

So the intent flow could not be proven end to end on Saigon that day by either route:

| Route | Why it failed |
| --- | --- |
| Chance game through intents | The intent is accepted, but the duel waits on a coordinator that never calls back |
| Skill game through intents | Rejected at validation: the intent path did not admit game types 3 or 4 |

**What is proven instead:** the intent flow’s code paths are covered by the unit and wire
suites, and the contract-side behaviour is covered by the Hardhat suite. The last mile was
blocked on a product decision, not on a bug.

**The decision needed (2026-10-22).** Skill duels resolve by attestation, not by VRF, so they
do not need an oracle at all — which makes them the natural first flow to prove on chain. Two
ways to get there:

1. **Admit skill game types in the intent path** (config + the skill settlement path).
   Contract change, deploy, and the pairing flow becomes provable on testnet immediately.
   *Already taken in `main` via PR #1521.*
2. **Keep skill duels on the operator path**, which means the operator still signs for them
   and the intent flow stays a chance-games-only feature until the VRF oracle works on
   testnet.

Option 1 is the one that makes the pair-funded model real for every game type; option 2
leaves half the catalogue funded by the platform.

> Incorporada de la rama `ci/wire-tests` (#1518) al fusionar contra un `main` que ya tenia las
> secciones 6 a 13; renumerada §8 → §14. **Relación con §13:** son dos parejas de cuentas
> medidas en la misma jornada (bloque 56 712 213) que **disienten sobre el estado de fondos**
> (§13: «fondos no son el problema» con 0.1997 USDC por jugador — contradicho por su propia
> tabla; §14: 0 USDC medidos, y ese sí era el bloqueo). Gana §14 en coherencia interna: sus
> números y su conclusión cuadran. Re-medir antes de citar cualquiera de las dos como actual.


## 14. Pairing by intent on Saigon (chess), checked 2026-10-22

The pairing work (ADR-0026) moves the money commitment to the players. Chess
(`gameType 3`) is the only duel that can be proven end to end on Saigon today,
because it needs no VRF: chance duels wait on a coordinator that does not fulfil
on demand (see §3).

**What was measured.** Read-only, against the canonical testnet vault
`0xc36fb6069f7104447553415d73b25eb9ffde3cac`, block **56 712 213**:

| Account | Address | RON | USDC | allowance to vault |
| --- | --- | --- | --- | --- |
| player A | `0x3Cb992c8b6EaC67A9FB808Fa031b6FE4892262cd` | 0.4939 | **0** | 0 |
| player B | `0xEB2C935b060624245FA414d717856B20da834fDB` | 0.4946 | **0** | 0 |

Reproduce it with:

```
cd contracts
set -a && . /path/to/players.env && set +a      # PLAYER_A_PK / PLAYER_B_PK
node --import tsx scripts/e2e/check-players-saigon.ts
```

**Blocker: no USDC.** `createDuelIntent` escrows `tier` USDC, so with a zero
balance the intent cannot even be opened. The testnet token is an
`ERC20PresetMinterPauser` (`0x067f…3f77`): a direct `mint` from either player
reverts with `ERC20PresetMinterPauser: must have minter role to mint`. Only the
holder of `MINTER_ROLE` (the operator/deployer key) can fund these accounts.

**What is therefore NOT proven on chain:** the intent → join → `DuelCreated`
sequence with two real players. It is implemented, unit and wire tested, and
merged (#1512, #1513, #1514); the last mile needs USDC in the two accounts.

**To close it:** transfer USDC (tier 1 is 5 USDC, plus headroom) from the minter
to both addresses above, then run the chess branch of
`scripts/e2e/duel-saigon.ts`. That script deploys its own mock coordinator, so it
does not need `DEPLOYER_PRIVATE_KEY` only for the chess path — it needs a deploy
key for the mock, which is why a funded-deployer path is the cheaper route.
