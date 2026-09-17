/**
 * Real pipeline implementation for the BDD mock Redis store.
 *
 * Creates a proxy-based pipeline that records commands and executes them
 * via the mock's individual method implementations.
 */

import type { BDDPipeline } from './bdd-mock-redis.js';

export function createRealPipeline(methods: Record<string, unknown>): BDDPipeline {
  const commands: Array<{ method: string; args: unknown[] }> = [];
  let execFn: (() => Promise<Array<[null, unknown] | [Error, null]>>) | null = null;

  const pipeExec = async (): Promise<Array<[null, unknown] | [Error, null]>> => {
    if (execFn) return execFn();
    const results: Array<[null, unknown] | [Error, null]> = [];
    for (const cmd of commands) {
      const fn = methods[cmd.method] as ((...args: unknown[]) => Promise<unknown>) | undefined;
      if (fn) {
        try {
          const result = await fn(...cmd.args);
          results.push([null, result]);
        } catch (err) {
          results.push([err as Error, null]);
        }
      } else {
        results.push([null, null]);
      }
    }
    return results;
  };

  const pipe: BDDPipeline = {
    exec: pipeExec,
    get length() {
      return commands.length;
    },
  };

  return new Proxy(pipe, {
    get(target, prop, receiver) {
      if (prop === 'exec') return target.exec;
      if (prop === 'length') return target.length;
      return (...args: unknown[]) => {
        commands.push({ method: String(prop), args });
        return receiver;
      };
    },
    set(_target, prop, value) {
      if (prop === 'exec' && typeof value === 'function') {
        execFn = value;
        return true;
      }
      return false;
    },
  });
}
