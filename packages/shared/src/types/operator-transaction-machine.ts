import { makeStateMachine } from './duel-state-machine.js'

export const OperatorTxState = {
  PENDING_NONCE: 'PENDING_NONCE',
  SIGNED: 'SIGNED',
  BROADCAST: 'BROADCAST',
  MINING: 'MINING',
  CONFIRMED: 'CONFIRMED',
  FAILED: 'FAILED',
} as const

export type OperatorTxState =
  (typeof OperatorTxState)[keyof typeof OperatorTxState]

export const OPERATOR_TX_TRANSITIONS: Record<OperatorTxState, OperatorTxState[]> = {
  [OperatorTxState.PENDING_NONCE]: [OperatorTxState.SIGNED],
  [OperatorTxState.SIGNED]: [OperatorTxState.BROADCAST],
  [OperatorTxState.BROADCAST]: [OperatorTxState.MINING],
  [OperatorTxState.MINING]: [OperatorTxState.CONFIRMED, OperatorTxState.FAILED],
  [OperatorTxState.CONFIRMED]: [],
  [OperatorTxState.FAILED]: [],
}

export const OperatorTxMachine = makeStateMachine<OperatorTxState>(
  OPERATOR_TX_TRANSITIONS,
)
