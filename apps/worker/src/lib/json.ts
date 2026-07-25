/**
 * JSON serialisation helpers for BigInt fields — re-exported from shared.
 *
 * The canonical implementation lives in `packages/shared/src/lib/bigint-json.ts`
 * so both the worker and the frontend can import from a single source.
 *
 * Consumers: logger, WS message outbox, HTTP responses.
 */
export { bigIntReplacer, bigIntReviver } from '@cryptoduels/shared/src/lib/bigint-json.js';
