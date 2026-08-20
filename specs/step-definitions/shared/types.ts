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
