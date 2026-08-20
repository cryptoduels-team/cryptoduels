export type ElementType<T> = T extends readonly (infer U)[] ? U : never;

export type UnwrapPromise<T> = T extends Promise<infer U> ? U : T;

export type Params<T extends (...args: never[]) => unknown> = T extends (
  ...args: infer P
) => unknown
  ? P
  : never;
