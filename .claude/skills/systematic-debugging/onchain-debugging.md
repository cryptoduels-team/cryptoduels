# On-Chain Debugging — CryptoDuels

## Core Rule

**Simulate before sending.** A transaction that reverts on-chain costs gas and leaves state unclear.
Use `simulateContract` to catch reverts locally before submitting.

## 1. Decode a Revert Reason (viem 2.x)

```typescript
import {
  createPublicClient,
  http,
  BaseError,
  ContractFunctionRevertedError,
} from 'viem';

try {
  await publicClient.simulateContract({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    functionName: 'enterDuel',
    args: [duelId, amount],
    account: playerAddress,
  });
} catch (err) {
  if (err instanceof BaseError) {
    // Walk the error chain to find the innermost revert
    const revertErr = err.walk(
      (e) => e instanceof ContractFunctionRevertedError
    );
    if (revertErr instanceof ContractFunctionRevertedError) {
      console.error('Custom error name:', revertErr.data?.errorName);
      console.error('Custom error args:', revertErr.data?.args);
    } else {
      // Not a revert — may be network, ABI mismatch, etc.
      console.error('BaseError shortMessage:', err.shortMessage);
    }
  }
}
```

**Why `BaseError.walk()`?** viem wraps errors in multiple layers
(transport → RPC → contract). `.walk()` descends the `.cause` chain until
the predicate matches, surfacing the actual `ContractFunctionRevertedError`
without manually unwrapping each layer.

## 2. Common CryptoDuels Revert Sources

| Symptom | First check |
|---------|-------------|
| `enterDuel` reverts | Player balance in Vault < stake; USDC allowance < amount |
| `resolveGame` reverts | VRF callback not received yet; wrong resolver caller |
| `withdraw` reverts | Escrow still locked; duel not settled |
| Any tx reverts with no data | Check `simulateContract` — may be a Solidity `require` without message |

## 3. Gas Estimation Failure

Gas estimation fails when the tx would revert. Run `simulateContract` first —
if simulation succeeds but gas estimation fails, the node is out of sync with
the latest block. Retry with an explicit `gas` override as a temporary
diagnostic (never ship with hardcoded gas).

## 4. Nonce Gap

Nonce gaps occur when a tx is dropped from mempool (underpriced, expired) but
the nonce counter advanced locally. Symptoms: subsequent txs stuck "pending".

Diagnostic sequence:
1. Fetch on-chain nonce: `publicClient.getTransactionCount({ address, blockTag: 'pending' })`
2. Compare with local nonce counter in the operator wallet queue
3. If on-chain < local → dropped tx. Replace it or reset local counter to on-chain value.

Cross-ref: `nonce-management` skill for operator queue implementation.

## 5. Event Not Emitted / Wrong Value

1. Confirm tx mined: `publicClient.getTransactionReceipt({ hash })`
2. Inspect raw logs: `receipt.logs` — decode with `decodeEventLog` from viem
3. If event absent from receipt: the code path that emits it was not reached
   (check require/conditions before the emit).
4. If event present but value wrong: add `simulateContract` call before the
   tx and inspect the return value — it will show the computed value before
   state is committed.

```typescript
import { decodeEventLog } from 'viem';

for (const log of receipt.logs) {
  try {
    const decoded = decodeEventLog({
      abi: vaultAbi,
      data: log.data,
      topics: log.topics,
    });
    console.log(decoded.eventName, decoded.args);
  } catch {
    // log not from this ABI — skip
  }
}
```

## 6. VRF Callback Not Arriving

VRF is async: `requestRandomness()` emits a request event; the callback
`fulfillRandomness()` arrives in a separate tx from the VRF provider.

Diagnostic steps:
1. Confirm request tx mined and event emitted (step 5 above).
2. Check VRF provider dashboard / explorer for pending requests.
3. On Saigon testnet: VRF may have longer confirmation windows — wait at least
   2–3 minutes before concluding callback is missing.
4. Verify `fulfillRandomness` is `external` and the VRF oracle address is
   whitelisted in the contract; a silent revert from the oracle is invisible
   to your app.
5. If callback arrives but game does not resolve: add a test that calls
   `fulfillRandomness` directly from a privileged address (owner/mock oracle).

## 7. `simulateCalls` — Multi-Call Simulation (viem 2.x)

When debugging a sequence of contract interactions (e.g. approve → enterDuel → resolveGame), use `simulateCalls` to simulate all steps atomically in a single RPC call via `eth_simulateV1`. This avoids manual chaining and surfaces where in the sequence the revert occurs.

```typescript
import { publicClient } from './client';

const results = await publicClient.simulateCalls({
  calls: [
    {
      to: USDC_ADDRESS,
      abi: erc20Abi,
      functionName: 'approve',
      args: [VAULT_ADDRESS, amount],
      account: playerAddress,
    },
    {
      to: VAULT_ADDRESS,
      abi: vaultAbi,
      functionName: 'enterDuel',
      args: [duelId, amount],
      account: playerAddress,
    },
  ],
});
// results[i].result / results[i].error for each call
```

Note: `eth_simulateV1` requires node support (Saigon testnet + most public RPC providers support it as of 2026; check if calls error with `-32601`).

## 8. `debug_traceTransaction` (Advanced)

Ronin public RPC endpoints typically **disable** trace methods. Only use this
if your RPC provider explicitly supports it (e.g. a private node or
dedicated archive node):

```typescript
const trace = await publicClient.request({
  method: 'debug_traceTransaction',
  params: [txHash, { tracer: 'callTracer' }],
});
```

For local Hardhat 3 / Foundry:

```bash
# Foundry: replay a tx against a fork
cast run <txHash> --rpc-url $RONIN_RPC_URL

# Hardhat 3: enable tracing in hardhat.config.ts
# networks.hardhat.enableRip7702 and tracing are on by default in v3
```
