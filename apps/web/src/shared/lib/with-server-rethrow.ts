import { unstable_rethrow } from "next/navigation";

export function withServerRethrow<TArgs extends unknown[], TResult>(
  fn: (...args: TArgs) => Promise<TResult>,
  errorMessage: string,
): (...args: TArgs) => Promise<TResult> {
  return async (...args: TArgs) => {
    try {
      return await fn(...args);
    } catch (error) {
      unstable_rethrow(error);
      throw new Error(errorMessage, { cause: error });
    }
  };
}
