# Environments

> **Status: normative** para direcciones y configuración por red · Última verificación: 2026-10-19
> · Owner: director de producto
>
> Las direcciones de esta página son las canónicas. Si un documento, script o variable de entorno
> apunta a otra, está desactualizado: ver `PRE-MAINNET-CHECKLIST.md` y `SAIGON-E2E.md` (histórico).

**Policy (2026-10-19):** CryptoDuels operates **entirely on Saigon** during the
testing and stabilization phase. Mainnet is a separate, later decision that
requires the stabilization phase to be closed. Nothing in this repository
deploys to mainnet without `CONFIRM_MAINNET_DEPLOY=true`, which is the guard
that keeps that promise honest.

## Saigon staging (canonical)

Everything — worker, web, parity gate, runbooks — must point at this stack.

| Contract | Address |
| --- | --- |
| `CryptoDuelsVault` (ERC1967 proxy, initialized) | `0x7779d43095d3eee830b77aee9914e340d4253f20` |
| `CryptoDuelsVault` implementation | `0x1abd4dd13652b4ecc45ef56ca8ff8ddd71ec361d` |
| `GameResolver` | `0xced36bca3fcd83e8ac518726721f22a028a9e8d7` |
| USDC | `0x067fbff8990c58ab90bae3c97241c5d736053f77` |
| Ronin VRF coordinator | `0xa60c1e07fa030e4b49eb54950adb298ab94dd312` |

Deploy block **56573678** (`VAULT_DEPLOY_BLOCK` in the worker). This stack was
deployed by `pnpm deploy:saigon` from an empty ledger and carries the fixes from
the judgment-day review: the `inDuel` guards on the intent path, the
`lastActiveDuelId` write, the no-RON rule for skill duels, and the commission
frozen at match time (`feeBpsAtMatch`).

Configuration read back from the chain, not assumed:

- `duelExpirationBlocks` = **300** (10 minutes at 2 s/block);
- `expirationBounty` = **100000** (0.10 USDC, paid to whoever expires a duel);
- tiers, matching `packages/shared/src/constants/tiers.ts`:

| Tier | Entry | Fee | Prize |
| --- | --- | --- | --- |
| Nano | 1.00 | 10 % | 1.80 |
| Micro | 5.00 | 6 % | 9.40 |
| Standard | 10.00 | 5 % | 19.00 |
| Pro | 25.00 | 4 % | 48.00 |
| Elite | 50.00 | 3 % | 97.00 |
| Champion | 100.00 | 2.5 % | 195.00 |

Deployer/owner: `0x257cAd0e46E98c155765060Bed21DF70EbB5D11e`. The three fee
receivers point at that same address for now; multisig comes later.

### Verify it

```bash
cd contracts
NETWORK=saigon VAULT_ADDRESS=0x7779d43095d3eee830b77aee9914e340d4253f20 \
  REQUIRE_ALL_SEEDED=1 node --import tsx scripts/check-tier-parity.ts
```

### Redeploy it

```bash
cd contracts
set -a && . ./.env && set +a
pnpm run deploy:saigon          # resolver + implementation + proxy + initialize
VAULT_ADDRESS=<proxy> node --import tsx scripts/configure-tiers.ts
NETWORK=saigon VAULT_ADDRESS=<proxy> REQUIRE_ALL_SEEDED=1 \
  node --import tsx scripts/check-tier-parity.ts
```

### What this vault adds (deployed 2026-10-22)

Proxy `0x7779d43095d3eee830b77aee9914e340d4253f20`, implementation
`0x5c136410c1e529177921319b55062ddf1fd70385`. It is the first stack carrying the
frozen skill classification: `duels()` returns twelve fields, the twelfth being
`skillAtMatch` (0 = legacy, 1 = chance, 2 = skill).

Verified on chain after the deploy: `setSkillGameType(3, true)` in
tx `0x37e864eb3980d2d2178419017442b785437d3b6aeeea299c8b3131d56292f2f6`, then a chess
duel created through the intent path (tx `0x5b86b9aa59f86c7f932b0132cb3cfd5ca66e2519b7088f32139d80cf2535154d`
intent, `0xd1678882335795d58f2732cd318e3d02126c8b270b78d8f0782dd3b43d99323a` join)
with `skillAtMatch = 2` and the vault holding zero native RON.

Pong (4) is left as a **chance** game here, on purpose: that is the divergence the
worker used to guess wrong about. The worker now asks this contract instead of its own
list, so the two agree by construction.

### Configure the skill game types before enabling traffic

A fresh vault ships with `isSkillGameType` **empty**, and that is deliberate: the
vault cannot guess which games resolve by attestation. Until the mapping is set,
`_validateGameType` rejects chess (3) and pong (4) with `InvalidGameType`, on both
the intent path and the operator path.

```bash
# One call per skill game type, signed by DEFAULT_ADMIN_ROLE.
# chess = 3, pong = 4
cast send <proxy> "setSkillGameType(uint8,bool)" 3 true --rpc-url $SAIGON_RPC_URL --private-key $ADMIN_KEY
cast send <proxy> "setSkillGameType(uint8,bool)" 4 true --rpc-url $SAIGON_RPC_URL --private-key $ADMIN_KEY

# Read back — do not assume the transaction succeeded because it mined.
cast call <proxy> "isSkillGameType(uint8)" 3 --rpc-url $SAIGON_RPC_URL   # 0x…01
cast call <proxy> "isSkillGameType(uint8)" 4 --rpc-url $SAIGON_RPC_URL   # 0x…01
```

**Order matters.** Upgrade or deploy, then configure, then start the worker. A
worker started against an unconfigured vault fails every skill `createDuel` with
`InvalidGameType` — fail-closed, so no funds move, but the matchmaking loop looks
broken while it is only unconfigured.

**Do not flip this mapping while duels of that type are in flight.** Twelve sites
read `isSkillGameType[duel.gameType]` during a duel's life, including every skill
resolution path and `cancelDuel`. Reclassifying a game type with an ACTIVE duel
leaves that duel with no exit except `emergencyCancel` (operator) or `expireDuel`
(after the expiration window, which keeps the entry fee). Treat it as a
deployment-time setting, not a runtime dial. Freezing the flag on the duel itself,
the way `feeBpsAtMatch` already freezes the commission, is tracked as its own
change.

**Pipeline repaired (2026-10-19).** `pnpm deploy:saigon` now deploys the whole
stack from an empty ledger. Four defects stood in the way, and the first was
ours, not the library's:

1. **Stale ledger.** The committed records in `deployments/saigon/` named an old
   vault (`0xf46e56…`), so rocketh took the *upgrade* path against a proxy this
   deployer does not administer, read an empty EIP-1967 admin slot (normal for
   UUPS) and tried to sign with the zero address, reporting
   `UnknownSignerError: Unknown signer for account 0x000…`. A new guard,
   `assertRecordedVaultIsControllable`, now refuses that situation up front with
   the instruction that actually fixes it (5 tests). Records are reconciled by
   deleting them, never by editing them.
2. **Dead scripts in the path.** `003_deploy_timelock` deployed a
   `TimelockController` that was never compiled, and `004_transfer_ownership`
   called `network.provider`, removed in Hardhat 3. Neither could ever run; both
   are gone. Governance hardening (Safe + timelock) is deferred by decision and
   returns with real artifacts and tests when it lands.
3. **Gas fees.** rocketh built its own client and ignored the network price, so
   Saigon rejected every transaction as underpriced. The scripts pass explicit
   EIP-1559 fees (`deploy/tx-fees.ts`) and `deploy:saigon` compiles first, then
   deploys with `--no-compile` so the viaIR artifact is the one used.
4. **Hard-coded vault addresses.** `configure-tiers` and `cancel-stuck-duel`
   carried `0xf46e56…` in source. Both now read `VAULT_ADDRESS` and refuse to run
   without it: a baked-in address is how tiers once landed on a retired vault.
   `configure-tiers` also stopped keeping its own tier table and reads
   `packages/shared/src/constants/tiers.ts`, because the local copy had drifted
   to three tiers at 500/400/350 bps while the product had approved a six-tier
   ladder.

The repaired pipeline proved itself by deploying a complete, initialised stack
with all six tiers: vault `0x657bc7d4…5145`, implementation `0x610e8907…9852`,
resolver `0x0ed79a51…2c77`, parity OK. That stack is the **proof**, not yet the
canonical one until the judgment-day contract fixes landed; that cutover is
done, and staging now runs the stack above.

`scripts/deploy-staging-saigon.ts` has been retired: the workaround existed only
to get past the defects above.

**Known limit.** Re-running the pipeline over an *existing* record takes the
upgrade path, which sends its transaction without the fee override and fails with
`transaction underpriced`. Until that is addressed, redeploying means clearing the
records for that network (the honest reset) or using `--reset`.

## Staging Redis

The worker refuses to start without `REDIS_URL`. It lives in Railway (project
`CryptoDuels`, workspace `cryptoduels-team`) and its host is
`redis.railway.internal`: **private to Railway's network**, so a local worker
cannot use it. The only valid way to run the worker against staging is to deploy
it to Railway.

## The orphan keeper is a long-running service, not a cron

Two Railway services run the same image repository: `worker` and `keeper`. The
keeper expires duels the worker never observed, with its own key so it never
competes with the worker for a nonce.

It runs as a **service**, not as a Railway cron, and the reason is latency against
a promise. The cron floor is five minutes and Railway does not commit to the
minute, so a stranded duel could wait ten. A long-running service sweeps every
sixty seconds. The cost difference is about $1.60 a month, and the keeper earns
that back in expiration bounties the first time it closes a duel.

Two things about the image that are easy to get wrong:

- It has its own `Dockerfile.keeper` because Railpack builds the monorepo and then
  failed to start this process. The service sets `dockerfilePath`; the image
  declares its own `CMD`.
- The platform `startCommand` **overrides** the image `CMD`, and setting it to
  `null` over the API does not clear it — it keeps the previous value. If the
  service ever behaves as though it is running old code, read
  `serviceInstance` and look at `startCommand` before redeploying.

The keeper process must not `unref` its timer: with no server beside it, that timer
is the only thing keeping Node alive. That distinction is pinned by tests K-13 and
K-14 in `orphan-duel-keeper.test.ts`.

## Railway runtime (verified 2026-10-19)

After correcting the variables, the deployed worker boots fully:

```
vrf:coordinator_aligned   coordinator=0xA60c…
rpc:connected             blockNumber=56567387
nonce:synced              nonce=670
redis:connected / ready   matchmaking=redis checkpoint=redis mutex=redis
reaper:started            intervalMs=30000 emergencyBlocks=300
worker:ready              vault=0xc36fb606… botEnabled=true
```

Two drifts had to be fixed first, and both belong to the failure class this
project already suffered once:

1. `VAULT_ADDRESS` pointed at `0xf46e56…`, not the canonical vault.
2. `VRF_ADDRESS` and `TESTNET_VRF_ADDRESS` pointed at `0xEa89…`, which returns
   **0** from `estimateRequestRandomFee` (the official coordinator returns
   ~0.205 RON). The worker's coordinator guard caught it and refused to start
   with `vrf:coordinator_mismatch`, which is exactly what that guard is for.

**Deployment source:** Railway builds `main`. The branch under development holds
work that is not merged yet — the worker in staging runs the code at `421045af`,
older than the refund economics, the tier ladder and the keeper fixes. Nothing
in this repository reaches staging until it is merged to `main` and redeployed.

### Keeper validated against this vault

`scripts/e2e/keeper-check-staging.ts` drives a real duel on the staging vault
through the real coordinator and runs the worker's own reaper over it. Result:

```
PASS  status after the keeper ran (4 = EXPIRED)
PASS  reaper reconciled in-memory state
PASS  both players notified
PASS  players refunded the same amount: 850000
PASS  keeper credited the bounty: 100000
PASS  escrow released: 0
```

A 1.00 Nano entry came back as 0.85 (85 %), the keeper earned 0.10 and paid
0.0026 RON of gas — the refund pays for itself on the production vault, not just
on a harness copy.

## Worker environment (staging)

The worker fails closed without Redis: `NonceManager` needs a shared nonce
queue, and `bootstrap.ts` refuses to start without it (by design — two workers
sharing an operator wallet with independent nonces would double-spend). Values
that are safe to commit:

| Variable | Staging value |
| --- | --- |
| `NODE_ENV` | `staging` |
| `CHAIN_ID` | `202601` |
| `RONIN_RPC_URL` | `https://saigon-testnet.roninchain.com/rpc` |
| `VAULT_ADDRESS` | `0x7779d43095d3eee830b77aee9914e340d4253f20` |
| `USDC_ADDRESS` | `0x067fbff8990c58ab90bae3c97241c5d736053f77` |
| `VRF_ADDRESS` | `0xa60c1e07fa030e4b49eb54950adb298ab94dd312` |

Never committed, always injected: `OPERATOR_PRIVATE_KEY` and `REDIS_URL`.
Verified without Redis: the worker connects to Saigon, resolves the operator,
syncs its nonce and reads the vault; it stops at `NonceManager requires Redis`.

## Retired Saigon vaults

Older testnet vaults from earlier iterations. Do not point anything at them;
they are kept only so the transaction histories stay interpretable.

| Vault | Why it is retired |
| --- | --- |
| `0xc1f3f384eb75e1b18e70f9d189e2b14464204e38` | Pre-bounty code; its duel 1 was expired manually to prove the refund path |
| `0xdc16bd9698d6e3c8c1176a882722bcd17ce11809` | Keeper validation run; hand-written 5 USDC @ 8 % tiers |
| `0x9c8c8ea6a2504477da9dbf3a7ef6ceca30d58ad4` | Harness run (Nano at 10 %) |
| `0xc3934f1737ae4812da14fb1fccd02c52aefbc104` | Harness run (Micro at 6 %) |
| `0x298060b301d77fa2f984beb0a15f76befbc51626` | Harness run (canonical tiers, before the ladder change) |
| `0x657bc7d47bc5d1c172cc3c97177165b33d9c5145` | Pipeline proof: first stack deployed end to end; retired by the judgment-day contract fixes |
| `0xc4e050bbfc3782b6faf8e541f9f81679dd9e775a` | Keeper-validated stack; retired when the commission snapshot landed |
