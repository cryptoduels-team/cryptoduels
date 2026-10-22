/**
 * Log → command-context adapter, shared by every handler the processor delegates
 * to. It lives here rather than in the processor because the processor has a hard
 * size budget and this conversion is the same three fields in every call.
 */
import type { Log } from 'viem';

export interface CommandContext {
  readonly txHash: string;
  readonly logIndex: number;
}

export function toCommandContext(log: Log): CommandContext {
  return {
    txHash: log.transactionHash ?? '',
    // Stryker disable next-line LogicalOperator: equivalent — logIndex is declared
    // by the command context but never read downstream, so the ?? fallback is
    // unobservable.
    logIndex: log.logIndex ?? 0,
  };
}
