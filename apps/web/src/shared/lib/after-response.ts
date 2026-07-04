import { after } from 'next/server';

export function scheduleAfterResponse(
  callback: () => Promise<void> | void,
): void {
  after(async () => {
    try {
      await callback();
    } catch (error) {
      console.error('after() callback failed', error);
    }
  });
}
