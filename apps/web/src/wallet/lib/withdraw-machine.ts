/**
 * Withdraw flow state machine — transition map + reducer.
 *
 * Pure transition function (no I/O, no side effects). Side effects (tx sends,
 * cache updates, analytics) remain in the hook and fire around dispatch calls.
 *
 * Steps (5 total):
 *   idle → withdrawing → confirming → done
 *                          ↑ error ←──┘
 *          ↑ reset ←───────────────────────┘
 */

// ── Types ────────────────────────────────────────────────────────────────────

export type WithdrawStep = 'idle' | 'withdrawing' | 'confirming' | 'done' | 'error';

export interface WithdrawFlowState {
  step: WithdrawStep;
  error: string | null;
  txHash: `0x${string}` | undefined;
  /** Amount confirmed via on-chain Withdrawn event (source of truth). */
  confirmedAmount: bigint | undefined;
}

// ── Events ───────────────────────────────────────────────────────────────────

/**
 * Typed event union derived from every setState call site in useWithdrawFlow.
 *
 * setState enumeration (in execution order during withdraw()):
 *   1. setState({ step: 'error', error: 'Billetera no conectada', ... })  — no wallet
 *   2. setState({ step: 'error', error: 'Error de conexión...', ... })    — no RPC
 *   3. setState({ step: 'error', error: 'Configuración incompleta...', ... }) — missing addr
 *   4. setState({ step: 'withdrawing', error: null, txHash: undefined, ... }) — flow start
 *   5. setState({ step: 'confirming', error: null, txHash, ... })         — tx sent
 *   6. setState({ step: 'done', error: null, txHash, confirmedAmount })   — receipt
 *   7. setState({ step: 'error', error: msg })                            — catch
 *   8. setState({ step: 'idle', error: null, txHash: undefined, ... })    — reset
 */
export type WithdrawEvent =
  | { type: 'WITHDRAW' }
  | { type: 'TX_SUBMITTED'; txHash: `0x${string}` }
  | { type: 'TX_CONFIRMED'; confirmedAmount: bigint }
  | { type: 'ERROR'; error: string }
  | { type: 'RESET' };

// ── Transition map ───────────────────────────────────────────────────────────

/**
 * Allowed transitions per step. `error` and `done` are terminal IN THIS TABLE:
 * the only way out of either is the RESET event, which is handled before the
 * lookup and always returns the initial state. The asymmetry is deliberate — a
 * user must always be able to retry a failed withdrawal — but it means this table
 * alone does not describe every exit.
 */
const TRANSITIONS: Record<WithdrawStep, WithdrawStep[]> = {
  idle: ['withdrawing', 'error'],
  withdrawing: ['confirming', 'error'],
  confirming: ['done', 'error'],
  done: [], // terminal
  error: [], // terminal
};

const EVENT_TARGET: Record<WithdrawEvent['type'], WithdrawStep> = {
  WITHDRAW: 'withdrawing',
  TX_SUBMITTED: 'confirming',
  TX_CONFIRMED: 'done',
  ERROR: 'error',
  RESET: 'idle', // never reaches the lookup (handled above); present so the Record is total
};

/**
 * Steps during which the hook is mid-transaction. The deposit machine exports the
 * equivalent set; keeping both next to their states is what stops a consumer from
 * recomputing "busy" inline and getting it subtly wrong.
 */
export const WITHDRAW_BUSY_STEPS: ReadonlySet<WithdrawStep> = new Set([
  'withdrawing',
  'confirming',
]);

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
export function withdrawTransition(
  state: WithdrawFlowState,
  event: WithdrawEvent,
): WithdrawFlowState {
  // RESET is a special event that always returns initial state.
  // Must be checked first before the switch narrows the event type.
  if ('RESET' === event.type) {
    return { ...INITIAL_WITHDRAW_STATE };
  }

  const allowed = TRANSITIONS[state.step];

  // Determine the target step for this event from the transition map.
  // Each event maps to exactly one allowed next step (if valid from current state).
  // A Record, not a switch: a missing key is now a compile error, so a new event
  // cannot be added and silently no-op here while the state-shaping switch below
  // handles it.
  const targetStep: WithdrawStep = EVENT_TARGET[event.type];

  if (!allowed.includes(targetStep)) {
    // Invalid transition — return state unchanged (unrepresentable transitions)
    return state;
  }

  // Build the new state with only the fields that change for this event.
  // spread preserves all carried fields (txHash, confirmedAmount, etc.)
  switch (event.type) {
    case 'WITHDRAW':
      return {
        step: 'withdrawing',
        error: null,
        txHash: undefined,
        confirmedAmount: undefined,
      };
    case 'TX_SUBMITTED':
      return { ...state, step: 'confirming', txHash: event.txHash };
    case 'TX_CONFIRMED':
      // `error: null` explicitly: the flow succeeded, and a spread would carry a
      // stale error into a state the UI renders as success.
      return { ...state, step: 'done', error: null, confirmedAmount: event.confirmedAmount };
    case 'ERROR':
      return { ...state, step: 'error', error: event.error };
  }
}

// ── Initial state ────────────────────────────────────────────────────────────

export const INITIAL_WITHDRAW_STATE: WithdrawFlowState = {
  step: 'idle',
  error: null,
  txHash: undefined,
  confirmedAmount: undefined,
};

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Whether a step is terminal (no outgoing transitions). */
export function isTerminalWithdrawStep(step: WithdrawStep): boolean {
  return TRANSITIONS[step].length === 0;
}

/** Allowed next steps from a given state. */
export function allowedWithdrawTransitions(from: WithdrawStep): WithdrawStep[] {
  return [...TRANSITIONS[from]];
}
