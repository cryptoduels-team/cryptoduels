export interface SpyFn<TArgs extends unknown[] = unknown[], TReturn = unknown> {
  (...args: TArgs): TReturn;
  mock: {
    calls: TArgs[];
    contexts: unknown[];
    results: Array<{ type: 'return' | 'throw'; value: unknown }>;
  };
  mockResolvedValue(value: TReturn): SpyFn<TArgs, TReturn>;
  mockReturnValue(value: TReturn): SpyFn<TArgs, TReturn>;
  mockImplementation(fn: (...args: TArgs) => TReturn): SpyFn<TArgs, TReturn>;
  mockResolvedValueOnce(value: TReturn): SpyFn<TArgs, TReturn>;
  mockReturnValueOnce(value: TReturn): SpyFn<TArgs, TReturn>;
  mockRejectedValueOnce(err: unknown): SpyFn<TArgs, TReturn>;
}

const onceValues = new WeakMap<object, unknown[]>();

export function createMockFn<TArgs extends unknown[] = unknown[], TReturn = unknown>(
  fn?: (...args: TArgs) => TReturn,
): SpyFn<TArgs, TReturn> {
  const mock: SpyFn<TArgs, TReturn>['mock'] = {
    calls: [],
    contexts: [],
    results: [],
  };

  const fnRef: { fn: ((...args: TArgs) => TReturn) | undefined } = { fn };

  function spyFn(this: unknown, ...args: TArgs): TReturn {
    mock.calls.push(args);
    mock.contexts.push(this);

    // Check queued once values first
    const queue = onceValues.get(spyFn);
    if (queue && queue.length > 0) {
      const val = queue.shift() as unknown;
      if (val === undefined) {
        mock.results.push({ type: 'return', value: undefined });
        return undefined as TReturn;
      }
      if (val instanceof Error) {
        mock.results.push({ type: 'throw', value: val });
        throw val;
      }
      mock.results.push({ type: 'return', value: val });
      return val as TReturn;
    }

    // Call the base function if provided
    if (fnRef.fn) {
      try {
        const result = fnRef.fn.apply(this, args);
        mock.results.push({ type: 'return', value: result });
        return result;
      } catch (err) {
        mock.results.push({ type: 'throw', value: err });
        throw err;
      }
    }

    mock.results.push({ type: 'return', value: undefined });
    return undefined as TReturn;
  }

  spyFn.mock = mock;

  spyFn.mockResolvedValue = (value: TReturn): SpyFn<TArgs, TReturn> => {
    fnRef.fn = (() => Promise.resolve(value)) as (...args: TArgs) => TReturn;
    return spyFn;
  };

  spyFn.mockReturnValue = (value: TReturn): SpyFn<TArgs, TReturn> => {
    fnRef.fn = (() => value) as (...args: TArgs) => TReturn;
    return spyFn;
  };

  spyFn.mockImplementation = (impl: (...args: TArgs) => TReturn): SpyFn<TArgs, TReturn> => {
    fnRef.fn = impl;
    return spyFn;
  };

  spyFn.mockResolvedValueOnce = (value: TReturn): SpyFn<TArgs, TReturn> => {
    if (!onceValues.has(spyFn)) onceValues.set(spyFn, []);
    onceValues.get(spyFn)?.push(value);
    return spyFn;
  };

  spyFn.mockReturnValueOnce = (value: TReturn): SpyFn<TArgs, TReturn> => {
    if (!onceValues.has(spyFn)) onceValues.set(spyFn, []);
    onceValues.get(spyFn)?.push(value);
    return spyFn;
  };

  spyFn.mockRejectedValueOnce = (err: unknown): SpyFn<TArgs, TReturn> => {
    if (!onceValues.has(spyFn)) onceValues.set(spyFn, []);
    onceValues.get(spyFn)?.push(err instanceof Error ? err : new Error(String(err)));
    return spyFn;
  };

  return spyFn;
}
