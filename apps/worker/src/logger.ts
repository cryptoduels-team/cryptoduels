/**
 * Structured JSON logger.
 *
 * Format: { action, timestamp, ...context }
 * All critical operations (deposits, withdrawals, duel creation/resolution,
 * operator tx, fee collection) MUST be logged per CLAUDE.md conventions.
 */

export type LogLevel = 'info' | 'warn' | 'error' | 'debug';

interface LogEntry {
  readonly action: string;
  readonly level: LogLevel;
  readonly timestamp: string;
  readonly [key: string]: unknown;
}

function emit(level: LogLevel, action: string, details?: Record<string, unknown>): void {
  const entry: LogEntry = {
    action,
    level,
    timestamp: new Date().toISOString(),
    ...details,
  };

  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  info: (action: string, details?: Record<string, unknown>) => emit('info', action, details),
  warn: (action: string, details?: Record<string, unknown>) => emit('warn', action, details),
  error: (action: string, details?: Record<string, unknown>) => emit('error', action, details),
  debug: (action: string, details?: Record<string, unknown>) => emit('debug', action, details),
} as const;
