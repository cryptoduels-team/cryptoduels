import pLimit from 'p-limit';
import { enforceGasCaps, type GasParams } from './rbf.js';

const txLimit = pLimit({ concurrency: 8, rejectOnClear: true });

export function limitTx<T>(fn: () => Promise<T>): Promise<T> {
  return txLimit(fn);
}

export function clearTxLimit(): void {
  txLimit.clearQueue();
}

/**
 * Enforce gas caps on fee params before sending.
 * Returns clamped params or the original if already within caps.
 */
export function clampGas(params: GasParams): GasParams {
  return enforceGasCaps(params);
}
