/**
 * String commands for the BDD mock Redis store.
 *
 * Re-exported from `test-support/mock-redis-commands.ts`: the two modules held
 * identical implementations of every command except `cmdSet`, which the BDD
 * copy had extended with `EX`. That extension now lives in the shared
 * implementation, so one copy serves both.
 */

export {
  cmdDel,
  cmdExists,
  cmdExpire,
  cmdGet,
  cmdGetdel,
  cmdIncr,
  cmdSet,
  cmdTtl,
} from '../test-support/mock-redis-commands.js';
