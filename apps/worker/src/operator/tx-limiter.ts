import pLimit from 'p-limit';

const txLimit = pLimit({ concurrency: 8, rejectOnClear: true });

export function limitTx<T>(fn: () => Promise<T>): Promise<T> {
  return txLimit(fn);
}

export function clearTxLimit(): void {
  txLimit.clearQueue();
}
