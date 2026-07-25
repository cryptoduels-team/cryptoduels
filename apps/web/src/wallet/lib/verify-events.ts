import { erc20Abi, type Hash, isAddressEqual, type PublicClient, parseEventLogs } from 'viem';
import { USDC_ADDRESS, VAULT_ADDRESS } from '@/contracts/addresses';
import { vaultAbi } from '@/contracts/vault-abi';

/** Timeout for waiting on a transaction receipt (~60s, allows for RPC delays and reorgs). */
const RECEIPT_TIMEOUT_MS = 60_000;

/**
 * Verify the `Approval` event was emitted by the USDC contract in a tx receipt
 * and that the approved amount matches the expected value.
 *
 * @security A successful tx receipt (`status: 'success'`) only means the
 *   tx didn't revert — it does NOT confirm the contract recorded the right
 *   amount. The event `value` field is the source of truth.
 * @security Receipt logs are pre-filtered by `log.address === USDC_ADDRESS`
 *   to prevent cross-contract spoofing — a malicious contract in a multi-call
 *   tx could emit a matching `Approval` event to bypass verification.
 * @security `waitForTransactionReceipt` has a 60s timeout to prevent
 *   indefinite hangs on dropped transactions.
 *
 * @throws Error if the tx reverted (`receipt.status !== 'success'`).
 * @throws Error if the Approval event is not found in the USDC contract logs.
 * @throws Error if the approved value does not match `expectedAmount`.
 */
export async function verifyApprovalEvent(
  publicClient: PublicClient,
  txHash: Hash,
  expectedAmount: bigint,
  ownerAddress: `0x${string}`,
): Promise<void> {
  const receipt = await publicClient.waitForTransactionReceipt({
    hash: txHash,
    timeout: RECEIPT_TIMEOUT_MS,
  });
  if (receipt.status !== 'success') {
    throw new Error(`Approval tx reverted — hash: ${txHash}`);
  }
  const usdcLogs = receipt.logs.filter((l) => isAddressEqual(l.address, USDC_ADDRESS));
  const logs = parseEventLogs({
    abi: erc20Abi,
    eventName: 'Approval',
    logs: usdcLogs,
    args: { owner: ownerAddress, spender: VAULT_ADDRESS },
  });
  if (logs.length === 0) {
    throw new Error('Approval event not found in USDC contract logs — tx may have not approved');
  }
  const approvedValue = logs[0].args.value;
  if (approvedValue !== expectedAmount) {
    throw new Error(`Approval mismatch: expected ${expectedAmount}, got ${approvedValue}`);
  }
}

/**
 * Verify the `Deposited` event was emitted by the Vault contract in a tx
 * receipt and that the deposited amount matches the expected value.
 *
 * @security The on-chain `Deposited` event is the source of truth for the
 *   actual amount credited to the player's vault balance. A receipt with
 *   `status: 'success'` does not guarantee the correct amount was recorded.
 * @security Receipt logs are pre-filtered by `log.address === VAULT_ADDRESS`
 *   to prevent cross-contract spoofing — a malicious contract in a multi-call
 *   tx could emit a matching `Deposited` event to bypass verification.
 * @security `waitForTransactionReceipt` has a 60s timeout to prevent
 *   indefinite hangs on dropped transactions.
 *
 * @throws Error if the tx reverted (`receipt.status !== 'success'`).
 * @throws Error if the Deposited event is not found in the Vault contract logs.
 * @throws Error if the deposited amount does not match `expectedAmount`.
 */
export async function verifyDepositEvent(
  publicClient: PublicClient,
  txHash: Hash,
  expectedAmount: bigint,
  playerAddress: `0x${string}`,
): Promise<void> {
  const receipt = await publicClient.waitForTransactionReceipt({
    hash: txHash,
    timeout: RECEIPT_TIMEOUT_MS,
  });
  if (receipt.status !== 'success') {
    throw new Error(`Deposit tx reverted — hash: ${txHash}`);
  }
  const vaultLogs = receipt.logs.filter((l) => isAddressEqual(l.address, VAULT_ADDRESS));
  const logs = parseEventLogs({
    abi: vaultAbi,
    eventName: 'Deposited',
    logs: vaultLogs,
    args: { player: playerAddress },
  });
  if (logs.length === 0) {
    throw new Error(
      'Deposited event not found in Vault contract logs — deposit may not have been recorded',
    );
  }
  const depositedAmount = logs[0].args.amount;
  if (depositedAmount !== expectedAmount) {
    throw new Error(`Deposit amount mismatch: expected ${expectedAmount}, got ${depositedAmount}`);
  }
}
