import { assertMockMode } from '@/shared/lib/env';

// @security Mock data must never execute in production.
assertMockMode('mock-transactions');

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

export const MOCK_TRANSACTIONS: Transaction[] = [
  {
    id: 'tx-1',
    type: 'deposit',
    description: 'Depósito',
    amount: '50.00',
    relativeTime: 'Hace 2 horas',
    status: 'confirmed',
    txHash: '0xabc123def456abc123def456abc123def456abc123def456abc123def456abc1',
  },
  {
    id: 'tx-2',
    type: 'win',
    description: 'Victoria: Cara o Cruz',
    amount: '9.60',
    relativeTime: 'Hace 3 horas',
    status: 'confirmed',
    txHash: '0xbcd234ef5678bcd234ef5678bcd234ef5678bcd234ef5678bcd234ef5678bcd2',
  },
  {
    id: 'tx-3',
    type: 'loss',
    description: 'Derrota: Dados',
    amount: '5.00',
    relativeTime: 'Hace 5 horas',
    status: 'confirmed',
    txHash: '0xcde345f06789cde345f06789cde345f06789cde345f06789cde345f06789cde3',
  },
  {
    id: 'tx-4',
    type: 'win',
    description: 'Victoria: Higher/Lower',
    amount: '19.30',
    relativeTime: 'Hace 1 día',
    status: 'confirmed',
    txHash: '0xdef456017890def456017890def456017890def456017890def456017890def4',
  },
  {
    id: 'tx-5',
    type: 'withdraw',
    description: 'Retiro',
    amount: '25.00',
    relativeTime: 'Hace 2 días',
    status: 'confirmed',
    txHash: '0xef56701289abef56701289abef56701289abef56701289abef56701289abef56',
  },
  {
    id: 'tx-6',
    type: 'deposit',
    description: 'Depósito',
    amount: '100.00',
    relativeTime: 'Hace 3 días',
    status: 'confirmed',
    txHash: '0xf0678123bcdef0678123bcdef0678123bcdef0678123bcdef0678123bcdef067',
  },
  {
    id: 'tx-7',
    type: 'win',
    description: 'Victoria: Dados',
    amount: '48.50',
    relativeTime: 'Hace 4 días',
    status: 'confirmed',
    txHash: '0x0789234cdef0789234cdef0789234cdef0789234cdef0789234cdef0789234cd',
  },
  {
    id: 'tx-8',
    type: 'deposit',
    description: 'Depósito',
    amount: '50.00',
    relativeTime: 'Hace 5 días',
    status: 'pending',
    txHash: '0x189a345def01189a345def01189a345def01189a345def01189a345def01189a',
  },
];

export const DEPOSIT_QUICK_AMOUNTS = [10, 25, 50, 100, 250] as const;
export const WITHDRAW_QUICK_AMOUNTS = [25, 50, 100, 250] as const;
