import { use } from "react";

export function usePromise<T>(promise: Promise<T>): T {
  return use(promise);
}
