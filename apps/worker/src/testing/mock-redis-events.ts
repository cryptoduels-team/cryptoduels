/**
 * EventEmitter helpers for the mock Redis store.
 *
 * Handler params use `any` (suppressed): mock handlers register with concrete
 * parameter types; `any` is what makes the untyped emitter usable from both
 * vi.fn() doubles and the intersection-overload BDDMockRedis type.
 */

export function createEventEmitter() {
  const eventHandlers = new Map<string, Array<(...args: unknown[]) => void>>();

  function on(
    event: string,
    // biome-ignore lint/suspicious/noExplicitAny: emitter handler contravariance — see module doc
    handler: (...args: any[]) => void,
  ): void {
    if (!eventHandlers.has(event)) eventHandlers.set(event, []);
    eventHandlers.get(event)?.push(handler);
  }

  function once(
    event: string,
    // biome-ignore lint/suspicious/noExplicitAny: emitter handler contravariance — see module doc
    handler: (...args: any[]) => void,
  ): void {
    // biome-ignore lint/suspicious/noExplicitAny: same contravariance as on()
    const wrapper = (...args: any[]) => {
      handler(...args);
      const h = eventHandlers.get(event);
      if (h) {
        const i = h.indexOf(wrapper);
        if (i >= 0) h.splice(i, 1);
      }
    };
    if (!eventHandlers.has(event)) eventHandlers.set(event, []);
    eventHandlers.get(event)?.push(wrapper);
  }

  function off(
    event: string,
    // biome-ignore lint/suspicious/noExplicitAny: emitter handler contravariance — see module doc
    handler?: (...args: any[]) => void,
  ): void {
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
