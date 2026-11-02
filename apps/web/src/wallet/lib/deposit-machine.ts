/**
 * Deposit flow state machine — transition map + reducer.
 *
 * Pure transition function (no I/O, no side effects). Side effects (tx sends,
 * cache updates, analytics) remain in the hook and fire around dispatch calls.
 *
 * Steps (8 total):
 *   idle → checking → approving → approve-confirming → depositing → deposit-confirming → done
 *                                                                  (skip approve branch)
 *          ↑ error ←───┴──────────────────────────────────────────────────────────┘
 *          ↑ reset ←───┴──────────────────────────────────────────────────────────┘
 *
 * BUSY_STEPS = checking | approving | approve-confirming | depositing | deposit-confirming
 */

// ── Types ────────────────────────────────────────────────────────────────────

export type DepositStep =
  | 'idle'
  | 'checking'
  | 'approving'
  | 'approve-confirming'
  | 'depositing'
  | 'deposit-confirming'
  | 'done'
  | 'error';

export interface DepositFlowState {
  step: DepositStep;
  error: string | null;
  approveTxHash: `0x${string}` | undefined;
  depositTxHash: `0x${string}` | undefined;
  /** Amount confirmed via on-chain Deposited event (source of truth). */
  confirmedAmount: bigint | undefined;
}

// ── BUSY_STEPS (re-exported from hook for backward compat) ──────────────────

/** Steps during which the hook is mid-transaction. Re-exported from the hook. */
export const BUSY_STEPS: ReadonlySet<DepositStep> = new Set([
  'checking',
  'approving',
  'approve-confirming',
  'depositing',
  'deposit-confirming',
]);

// ── Events ───────────────────────────────────────────────────────────────────

/**
 * Typed event union derived from every setState call site in useDepositFlow.
 *
 * setState enumeration (in execution order during deposit()):
 *   1. setState({ step: 'error', error: 'Billetera no conectada' })           — no wallet
 *   2. setState({ step: 'error', error: 'Error de conexión...' })          — no RPC
 *   3. setState({ step: 'error', error: 'Configuración incompleta...' })   — missing addr
 *   4. setState({ step: 'error', error: 'Saldo insuficiente' })            — pre-flight
 *   5. setState({ step: 'checking', ... })                                — flow start
 *   6. setState({ step: 'approving' })                                    — step: approve
 *   7. setState({ step: 'approve-confirming', approveTxHash })            — step: approve-confirming
 *   8. setState({ step: 'depositing' })                                   — step: deposit
 *   9. setState({ step: 'deposit-confirming', depositTxHash })            — step: deposit-confirming
 *  10. setState({ step: 'done', confirmedAmount })                        — step: done
 *  11. setState({ step: 'error', error: msg })                            — catch
 *  12. setState({ step: 'idle', ... })                                    — reset
 */
export type DepositEvent =
  | { type: 'START' }
  | { type: 'NEEDS_APPROVAL' }
  | { type: 'APPROVE_SUBMITTED'; approveTxHash: `0x${string}` }
  | { type: 'DEPOSITING' }
  | { type: 'DEPOSIT_SUBMITTED'; depositTxHash: `0x${string}` }
  | { type: 'DEPOSIT_CONFIRMED'; confirmedAmount: bigint }
  | { type: 'ERROR'; error: string }
  | { type: 'RESET' };

// ── Transition map ───────────────────────────────────────────────────────────

/**
 * Allowed transitions per step. `error` and `done` are terminal IN THIS TABLE:
 * the only way out of either is the RESET event, which is handled before the
 * lookup and always returns the initial state. The asymmetry is deliberate — a
 * user must always be able to retry a failed deposit — but it means this table
 * alone does not describe every exit.
 */
const TRANSITIONS: Record<DepositStep, DepositStep[]> = {
  idle: ['checking', 'error'],
  checking: ['approving', 'depositing', 'error'],
  approving: ['approve-confirming', 'error'],
  'approve-confirming': ['depositing', 'error'],
  depositing: ['deposit-confirming', 'error'],
  'deposit-confirming': ['done', 'error'],
  done: [], // terminal
  error: [], // terminal
};

const EVENT_TARGET: Record<DepositEvent['type'], DepositStep> = {
  START: 'checking',
  NEEDS_APPROVAL: 'approving',
  APPROVE_SUBMITTED: 'approve-confirming',
  DEPOSITING: 'depositing',
  DEPOSIT_SUBMITTED: 'deposit-confirming',
  DEPOSIT_CONFIRMED: 'done',
  ERROR: 'error',
  RESET: 'idle', // never reaches the lookup (handled above); present so the Record is total
};

/**
 * Pure transition function — table-driven, side-effect-free.
 *
 * Rules:
 *   - RESET always → idle (ignores current state)
 *   - Invalid transitions → returns state unchanged (silent no-op)
 *   - Valid transitions → return new state with updated fields only
 *
 * Side effects (tx sends, cache updates, analytics) stay in the hook and
 * fire around dispatch calls — never inside this function.
 */
export function depositTransition(state: DepositFlowState, event: DepositEvent): DepositFlowState {
  // RESET is a special event that always returns initial state.
  // Must be checked first before the switch narrows the event type.
  if ('RESET' === event.type) {
    return { ...INITIAL_DEPOSIT_STATE };
  }

  const allowed = TRANSITIONS[state.step];

  // Determine the target step for this event from the transition map.
  // Each event maps to exactly one allowed next step (if valid from current state).
  // A Record, not a switch: a missing key is now a compile error, so a new event
  // cannot be added and silently no-op here while the state-shaping switch below
  // handles it.
  const targetStep: DepositStep = EVENT_TARGET[event.type];

  if (!allowed.includes(targetStep)) {
    // Invalid transition — return state unchanged (unrepresentable transitions)
    return state;
  }

  // Build the new state with only the fields that change for this event.
  // spread preserves all carried fields (txHash, confirmedAmount, etc.)
  switch (event.type) {
    case 'START':
      return {
        step: 'checking',
        error: null,
        approveTxHash: undefined,
        depositTxHash: undefined,
        confirmedAmount: undefined,
      };
    case 'NEEDS_APPROVAL':
      return { ...state, step: 'approving' };
    case 'APPROVE_SUBMITTED':
      return { ...state, step: 'approve-confirming', approveTxHash: event.approveTxHash };
    case 'DEPOSITING':
      return { ...state, step: 'depositing' };
    case 'DEPOSIT_SUBMITTED':
      return { ...state, step: 'deposit-confirming', depositTxHash: event.depositTxHash };
    case 'DEPOSIT_CONFIRMED':
      // `error: null` explicitly: the flow succeeded, and a spread would carry a
      // stale error into a state the UI renders as success.
      return { ...state, step: 'done', error: null, confirmedAmount: event.confirmedAmount };
    case 'ERROR':
      return { ...state, step: 'error', error: event.error };
  }
}

// ── Initial state ────────────────────────────────────────────────────────────

export const INITIAL_DEPOSIT_STATE: DepositFlowState = {
  step: 'idle',
  error: null,
  approveTxHash: undefined,
  depositTxHash: undefined,
  confirmedAmount: undefined,
};

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Whether a step is terminal (no outgoing transitions). */
export function isTerminalDepositStep(step: DepositStep): boolean {
  return TRANSITIONS[step].length === 0;
}

/** Allowed next steps from a given state. */
export function allowedDepositTransitions(from: DepositStep): DepositStep[] {
  return [...TRANSITIONS[from]];
}
