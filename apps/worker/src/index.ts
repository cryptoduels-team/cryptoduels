/**
 * CryptoDuels Worker — Entry Point
 *
 * Composition root: wires dependencies and starts the server.
 * Business logic lives in domain folders (auth, chess, duels, events, etc.).
 *
 * Startup: config → RPC → nonce → HTTP → WS → events → ready.
 * Shutdown: draining → notify clients → drain txs → close servers → exit.
 */

// Must be the first import: zod 4.5 auto-compiles every schema built after this statement; any reorder silently loses the fast path.
import 'zod/compile';
import 'dotenv/config';
import { main } from './bootstrap.js';
import { logger } from './logger.js';

main().catch((err: unknown) => {
  logger.error('worker:fatal', {
    error: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
