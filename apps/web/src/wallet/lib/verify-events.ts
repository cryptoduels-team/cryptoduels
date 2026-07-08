import { parseEventLogs, erc20Abi, type Hash, type PublicClient } from 'viem';
import { VAULT_ADDRESS } from '@/contracts/addresses';
import { vaultAbi } from '@/contracts/vault-abi';

/**
 * Verify the `Approval` event was emitted in a tx receipt and that the
 * approved amount matches the expected value.
 *
 * @security A successful tx receipt (`status: 'success'`) only means the
 *   tx didn't revert — it does NOT confirm the contract recorded the right
 *   amount. The event `value` field is the source of truth.
 *
 * @throws Error if the Approval event is not found in the receipt logs.
 * @throws Error if the approved value does not match `expectedAmount`.
 */
export async function verifyApprovalEvent(
  publicClient: PublicClient,
  txHash: Hash,
  expectedAmount: bigint,
  ownerAddress: `0x${string}`,
): Promise<void> {
  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
  const logs = parseEventLogs({
    abi: erc20Abi,
    eventName: 'Approval',
    logs: receipt.logs,
    args: { owner: ownerAddress, spender: VAULT_ADDRESS },
  });
  if (logs.length === 0) {
    throw new Error('Approval event not found in tx receipt — tx may have not approved');
  }
  const approvedValue = logs[0].args.value;
  if (approvedValue !== expectedAmount) {
    throw new Error(`Approval mismatch: expected ${expectedAmount}, got ${approvedValue}`);
  }
}

/**
 * Verify the `Deposited` event was emitted in a tx receipt and that the
 * deposited amount matches the expected value.
 *
 * @security The on-chain `Deposited` event is the source of truth for the
 *   actual amount credited to the player's vault balance. A receipt with
 *   `status: 'success'` does not guarantee the correct amount was recorded.
 *
 * @throws Error if the Deposited event is not found in the receipt logs.
 * @throws Error if the deposited amount does not match `expectedAmount`.
 */
export async function verifyDepositEvent(
  publicClient: PublicClient,
  txHash: Hash,
  expectedAmount: bigint,
  playerAddress: `0x${string}`,
): Promise<void> {
  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
  const logs = parseEventLogs({
    abi: vaultAbi,
    eventName: 'Deposited',
    logs: receipt.logs,
    args: { player: playerAddress },
  });
  if (logs.length === 0) {
    throw new Error('Deposited event not found — deposit may not have been recorded');
  }
  const depositedAmount = logs[0].args.amount;
  if (depositedAmount !== expectedAmount) {
    throw new Error(`Deposit amount mismatch: expected ${expectedAmount}, got ${depositedAmount}`);
  }
}
