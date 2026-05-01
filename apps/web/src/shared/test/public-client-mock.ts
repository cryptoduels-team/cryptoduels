import type { Mock } from 'vitest';
import { vi } from 'vitest';
import type { PublicClient } from 'viem';

export interface MockPublicClient {
  readContract: Mock;
  getContractEvents: Mock;
  _readContractCalls: unknown[];
}

export function createMockPublicClient(
  overrides?: Partial<Record<keyof PublicClient, unknown>>,
): MockPublicClient & PublicClient {
  const mock: MockPublicClient = {
    readContract: vi.fn(),
    getContractEvents: vi.fn(),
    _readContractCalls: [],
  };
  if (overrides) {
    Object.assign(mock, overrides);
  }
  // @security test-only helper, imported only from *.test.ts and excluded
  // from production bundles. Boundary cast: tests exercise only the methods
  // declared above; the rest of the PublicClient surface is intentionally
  // unmocked.
  return mock as unknown as MockPublicClient & PublicClient;
}
