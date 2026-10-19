# Environments

**Policy (2026-10-19):** CryptoDuels operates **entirely on Saigon** during the
testing and stabilization phase. Mainnet is a separate, later decision that
requires the stabilization phase to be closed. Nothing in this repository
deploys to mainnet without `CONFIRM_MAINNET_DEPLOY=true`, which is the guard
that keeps that promise honest.

## Saigon staging (canonical)

Everything — worker, web, parity gate, runbooks — must point at this stack.

| Contract | Address |
| --- | --- |
| `CryptoDuelsVault` (ERC1967 proxy, initialized) | `0xc4e050bbfc3782b6faf8e541f9f81679dd9e775a` |
| `CryptoDuelsVault` implementation | `0x8809eae0af4d2e0d8ecdd3ebc1c65e687c36d9c5` |
| `GameResolver` | `0xdd22c6b07787c4a619d0b9aae02b1b4e79d9daf6` |
| USDC | `0x067fbff8990c58ab90bae3c97241c5d736053f77` |
| Ronin VRF coordinator | `0xa60c1e07fa030e4b49eb54950adb298ab94dd312` |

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
NETWORK=saigon VAULT_ADDRESS=0xc4e050bbfc3782b6faf8e541f9f81679dd9e775a \
  REQUIRE_ALL_SEEDED=1 node --import tsx scripts/check-tier-parity.ts
```

### Redeploy it

```bash
cd contracts
set -a && . ./.env && set +a
node --import tsx scripts/deploy-staging-saigon.ts
```

The script verifies code size at every step, configures all six tiers from the
shared table, reads them back, and prints the environment block to paste above.

**Pipeline status (2026-10-19).** Two defects in `pnpm deploy:saigon`, in order:

1. *Fixed* — rocketh built its own viem client and ignored the network gas price,
   so Saigon rejected every transaction as underpriced. The deploy scripts now
   pass explicit EIP-1559 fees (`deploy/tx-fees.ts`) and the npm script compiles
   first, then deploys with `--no-compile` so the viaIR artifact is used.
   GameResolver and the vault implementation deploy.
2. *Open* — the proxy step inside `@rocketh/proxy` fails right after: it cannot
   resolve a deployment name for the implementation address and then calls
   `_execute` with account `0x000…`, raising `UnknownSignerError`. A library
   resolution bug on our call shape, not a contract problem.

`scripts/deploy-staging-saigon.ts` is a **temporary workaround, not the deploy
strategy**: it exists so staging can move while defect 2 is fixed, and it must be
retired once `pnpm deploy:saigon` completes end to end (deployment records,
ledger and post-deploy steps included).

## Staging Redis

The worker refuses to start without `REDIS_URL`. It lives in Railway (project
`CryptoDuels`, workspace `cryptoduels-team`) and its host is
`redis.railway.internal`: **private to Railway's network**, so a local worker
cannot use it. The only valid way to run the worker against staging is to deploy
it to Railway.

## Railway runtime (verified 2026-10-19)

After correcting the variables, the deployed worker boots fully:

```
vrf:coordinator_aligned   coordinator=0xA60c…
rpc:connected             blockNumber=56567387
nonce:synced              nonce=670
redis:connected / ready   matchmaking=redis checkpoint=redis mutex=redis
reaper:started            intervalMs=30000 emergencyBlocks=300
worker:ready              vault=0xc4e050… botEnabled=true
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
| `VAULT_ADDRESS` | `0xc4e050bbfc3782b6faf8e541f9f81679dd9e775a` |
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
