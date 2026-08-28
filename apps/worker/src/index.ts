/**
 * CryptoDuels Worker — Entry Point
 *
 * Composition root: wires dependencies and starts the server.
 * Business logic lives in domain folders (auth, chess, duels, events, etc.).
 *
 * Startup: config → RPC → nonce → HTTP → WS → events → ready.
 * Shutdown: draining → notify clients → drain txs → close servers → exit.
 */

import 'dotenv/config';
import { main } from './bootstrap.js';
import { logger } from './logger.js';

main().catch((err: unknown) => {
  logger.error('worker:fatal', {
    error: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
