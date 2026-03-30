/**
 * Transaction types and constants shared between mock and real modes.
 *
 * These are NOT mock data — they define the structure used by both the mock
 * layer and the future real implementation.
 */

export type TransactionType = 'deposit' | 'withdraw' | 'win' | 'loss';
export type TransactionStatus = 'confirmed' | 'pending';

export interface Transaction {
  id: string;
  type: TransactionType;
  description: string;
  amount: string;
  relativeTime: string;
  status: TransactionStatus;
  txHash: string;
}

export const DEPOSIT_QUICK_AMOUNTS = [10, 25, 50, 100, 250] as const;
export const WITHDRAW_QUICK_AMOUNTS = [25, 50, 100, 250] as const;
