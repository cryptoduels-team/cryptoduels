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
- Skill-duel settlement on chain (`settleSkillDuel` is covered by unit tests only).
- `withdraw` / `withdrawFees` against a live vault.
- Fee split across three distinct receivers: on Saigon `FEE_RON_ADDRESS`,
  `FEE_TREASURY_ADDRESS` and `FEE_OPS_ADDRESS` are all the deployer, so the
  harness reports one receiver and does not assert the 20/20/60 split.

## 8. Pairing by intent on Saigon, checked 2026-10-22

The pairing work (ADR-0026) moves the money commitment to the players. This
section records what was measured against the canonical testnet vault
, and what blocks a full run.

**Accounts and funds are not the problem.** Measured at block 56 712 213:

| Account | Address | RON | USDC |
| --- | --- | --- | --- |
| player A |  | 1.892 | 199 653 (0.1997) |
| player B |  | 0.103 | 199 699 (0.1997) |

Both hold enough for a tier-1 duel (5 USDC) many times over. The vault's USDC is
.

**The real blocker is the contract, and it is by design.** validates its game type () and accepts only
**0, 1, 2 and 5** — CoinFlip, Dice, HigherLower, RockPaperScissors. Every one of
those is a chance game, so every intent needs the VRF coordinator, which on
Saigon does not fulfil (see §3).

Chess (3) and Pong (4) are **rejected with `InvalidGameType(gameType)`**,
measured with `scripts/e2e/pairing-intents-saigon.ts`.

So the intent flow cannot be proven end to end on Saigon today by either route:

| Route | Why it fails |
| --- | --- |
| Chance game through intents | The intent is accepted, but the duel waits on a coordinator that never calls back |
| Skill game through intents | Rejected at validation: the intent path does not admit game types 3 or 4 |

**What is proven instead:** the intent flow's code paths are covered by 3023 unit
tests and 16 wire tests against a real Redis, and the contract-side behaviour is
covered by the Hardhat suite. The last mile is blocked on a product decision, not
on a bug.

**The decision needed.** Skill duels resolve by attestation, not by VRF, so they
do not need an oracle at all — which makes them the natural first flow to prove
on chain. Two ways to get there:

1. **Admit skill game types in the intent path** ( plus the
   skill settlement path). Contract change, deploy, and the pairing flow becomes
   provable on testnet immediately.
2. **Keep skill duels on **, which means the operator still signs for
   them and the intent flow stays a chance-games-only feature until the VRF
   oracle works on testnet.

Option 1 is the one that makes the pair-funded model real for every game type;
option 2 leaves half the catalogue funded by the platform.
