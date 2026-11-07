/**
 * Pipeline implementation for the BDD mock Redis store.
 *
 * Re-exported from `test-support/mock-redis-pipeline.ts`: the two files were the
 * same function with a different return-type annotation. `BDDPipeline` is
 * structurally identical to what the shared one returns.
 */

export { createRealPipeline } from '../test-support/mock-redis-pipeline.js';
