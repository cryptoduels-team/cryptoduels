/**
 * Shared types for BDD step definitions.
 *
 * Centralized interfaces used by multiple step definition files
 * to avoid circular imports and keep types DRY.
 */

/**
 * Event processing log — tracks handler invocations and side effects
 * during an event-processing scenario.
 */
export interface MatchEventLog {
  /** Number of times the primary handler was called. */
  handlerCalled: number;
  /** Whether notifyPlayers was triggered. */
  notifiedPlayers: boolean;
  /** Whether a WebSocket event emission occurred. */
  emitWSEvent: boolean;
  /** Last checkpoint block number. */
  checkpoint: bigint;
}

/**
 * Worker bridge context — shared state and accessor for async step defs.
 */
export interface WorkerBridgeContext<TWorker> {
  /** Mutable state object for the current scenario. */
  state: Record<string, unknown>;
  /** Synchronous accessor returning the worker instance. */
  getWorker(): TWorker | null;
}

/**
 * Structured error that a worker bridge step attaches to the scenario.
 */
export interface StepError {
  readonly step: string;
  readonly message: string;
  readonly severity: 'blocker' | 'recoverable';
}