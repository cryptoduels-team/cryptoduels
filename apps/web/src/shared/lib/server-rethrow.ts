import { unstable_rethrow } from 'next/navigation';

export async function withServerRethrow<T>(
  fn: () => Promise<T>,
): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    unstable_rethrow(error);
    throw error;
  }
}
