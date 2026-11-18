/**
 * Event-decode helpers shared by the queue-entry tests.
 *
 * Extracted during the #1720 R2 review: the QueueSettled decode was inline in
 * one test while two more settle paths needed the same pin, and the file
 * crossed the 5 000-token commit gate. Every settle path — release, withdraw,
 * re-entry — pins this event through the same helper.
 */
import { decodeEventLog } from 'viem';

export const QUEUE_SETTLED_ABI = [
  {
    anonymous: false,
    inputs: [
      { indexed: true, internalType: 'address', name: 'player', type: 'address' },
      { indexed: false, internalType: 'uint96', name: 'amount', type: 'uint96' },
    ],
    name: 'QueueSettled',
    type: 'event',
  },
] as const;

/**
 * Decode the QueueSettled event from a receipt, or null when absent. Order
 * independent: it scans every log, so extra events in the receipt are fine.
 */
export function findQueueSettled(receipt: {
  logs: readonly { data: string; topics: string[] }[];
}): { eventName: string; args: { player: string; amount: bigint } } | null {
  return (
    receipt.logs
      .map((log) => {
        try {
          return decodeEventLog({
            abi: QUEUE_SETTLED_ABI,
            data: log.data as `0x${string}`,
            topics: log.topics as [`0x${string}`, ...`0x${string}`[]],
          });
        } catch {
          return null;
        }
      })
      .find((decoded) => decoded?.eventName === 'QueueSettled') ?? null
  );
}
