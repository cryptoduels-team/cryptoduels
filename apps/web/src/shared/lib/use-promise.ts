import { use } from "react";

export interface ResolvablePromise<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
}

export function usePromise<T>(promise: Promise<T>): T {
  return use(promise);
}

export function createResolvablePromise<T>(): ResolvablePromise<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;

  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { promise, resolve, reject };
}

export async function usePromiseOrThrow<T>(
  promise: Promise<T>,
): Promise<T | null> {
  try {
    return await promise;
  } catch {
    return null;
  }
}
