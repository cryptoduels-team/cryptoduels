/**
 * EventEmitter helpers for the BDD mock Redis.
 *
 * Uses `any` params to satisfy TypeScript's contravariance rules for
 * intersection-overload types (BDDMockRedis overload check).
 */

export function createEventEmitter(): {
  on: (event: string, handler: (...args: any[]) => void) => void;
  once: (event: string, handler: (...args: any[]) => void) => void;
  off: (event: string, handler?: (...args: any[]) => void) => void;
  emit: (event: string, ...args: unknown[]) => boolean;
} {
  const eventHandlers = new Map<string, Array<(...args: unknown[]) => void>>();

  function on(event: string, handler: (...args: any[]) => void): void {
    if (!eventHandlers.has(event)) eventHandlers.set(event, []);
    eventHandlers.get(event)!.push(handler);
  }

  function once(event: string, handler: (...args: any[]) => void): void {
    const wrapper = (...args: any[]) => {
      handler(...args);
      const h = eventHandlers.get(event);
      if (h) {
        const i = h.indexOf(wrapper);
        if (i >= 0) h.splice(i, 1);
      }
    };
    if (!eventHandlers.has(event)) eventHandlers.set(event, []);
    eventHandlers.get(event)!.push(wrapper);
  }

  function off(event: string, handler?: (...args: any[]) => void): void {
    if (!handler) {
      eventHandlers.delete(event);
      return;
    }
    const h = eventHandlers.get(event);
    if (h) {
      const i = h.indexOf(handler);
      if (i >= 0) h.splice(i, 1);
    }
  }

  function emit(event: string, ...args: unknown[]) {
    const handlers = eventHandlers.get(event);
    if (handlers) {
      for (const h of handlers) {
        h(...args);
      }
    }
    return true;
  }

  return { on, once, off, emit };
}
