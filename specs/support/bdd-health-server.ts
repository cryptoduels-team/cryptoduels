/**
 * Singleton HealthServer for BDD scenarios.
 *
 * Created once and reused across all scenarios to avoid port exhaustion on
 * Windows where listen()/close() creates sockets stuck in TIME_WAIT.
 */

import type { PublicClient } from 'viem';
import type { HealthState } from '../../apps/worker/src/health/server.js';
import { HealthServer } from '../../apps/worker/src/health/server.js';

let _singletonServer: HealthServer | null = null;
let _singletonPort = 0;

async function _ensureSingleton(): Promise<{ server: HealthServer; port: number }> {
  if (!_singletonServer) {
    const mockClient = {
      getBlockNumber: async () => 100n,
    } as unknown as PublicClient;

    _singletonServer = new HealthServer({
      publicClient: mockClient,
      getOnlineCount: async () => 0,
      getQueueDepth: async () => 0,
      getActiveDuels: async () => 0,
    });
    await _singletonServer.listen(0);
    _singletonPort = (_singletonServer.httpServer?.address() as { port: number })?.port ?? 0;
  }
  return { server: _singletonServer, port: _singletonPort };
}

export function getBDDHealthServer(): { server: HealthServer; port: number } | null {
  return _singletonServer ? { server: _singletonServer, port: _singletonPort } : null;
}

export async function getOrCreateBDDHealthServer(): Promise<{
  server: HealthServer;
  port: number;
}> {
  return _ensureSingleton();
}

export function setHealthServerState(server: HealthServer, state: HealthState): void {
  server.setState(state);
}
