/**
 * TDD RED tests — Finding #1: IP cap broken behind proxy.
 *
 * WsServer must emit a structured warn log when `trustProxy` is false AND
 * deployment env vars are detected (RAILWAY_DEPLOYMENT_ID, RAILWAY_SERVICE_ID,
 * RENDER, FLY_APP_NAME, VERCEL). Config field `trustProxy` does not yet exist;
 * the constructor-time check does not yet run. ALL tests in this file fail on
 * the current codebase (RED state).
 *
 * Run: cd apps/worker && pnpm vitest run src/ws/server-trust-proxy.test.ts
 */

import { createServer } from 'node:http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildHarnessDeps } from '../__tests__/factories/ws-test-harness.js';
import { WsServer } from './server.js';

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
  },
}));

vi.mock('../matchmaking/bot.js', () => ({
  cancelBotMatch: vi.fn(),
  scheduleBotMatch: vi.fn(),
}));

vi.mock('../matchmaking/queue-timeout.js', () => ({
  cancelQueueTimeout: vi.fn(),
  startQueueTimeout: vi.fn(),
  cancelAllQueueTimeouts: vi.fn(),
}));

// All known deployment env vars the check must detect
const DEPLOYMENT_MARKERS = [
  'RAILWAY_DEPLOYMENT_ID',
  'RAILWAY_SERVICE_ID',
  'RENDER',
  'FLY_APP_NAME',
  'VERCEL',
];

describe('WsServer — trustProxy proxy-detection warning (Finding #1)', () => {
  // Save and restore any deployment markers that may be set in the environment
  let savedEnv: Record<string, string | undefined> = {};

  beforeEach(() => {
    vi.clearAllMocks();
    // Snapshot all deployment marker env vars before each test
    savedEnv = {};
    for (const key of DEPLOYMENT_MARKERS) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    // Restore env vars unconditionally
    for (const key of DEPLOYMENT_MARKERS) {
      if (savedEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = savedEnv[key];
      }
    }
  });

  function buildServerWithTrustProxy(trustProxy: boolean): WsServer {
    const httpServer = createServer();
    const deps = buildHarnessDeps();
    // Merge trustProxy into the config stub
    const depsWithTrustProxy = {
      ...deps,
      config: {
        ...((deps.config as unknown as Record<string, unknown>)),
        trustProxy,
      },
    };
    return new WsServer(httpServer, depsWithTrustProxy as unknown as typeof deps);
  }

  it('TP-01 emits warn log when trustProxy is false AND a deployment env var is detected', async () => {
    const { logger } = await import('../logger.js');

    process.env.RAILWAY_DEPLOYMENT_ID = 'deploy-xyz';

    buildServerWithTrustProxy(false);

    expect(logger.warn).toHaveBeenCalledOnce();
    const [action, payload] = (logger.warn as ReturnType<typeof vi.fn>).mock.calls[0] as [
      string,
      Record<string, unknown>,
    ];
    expect(action).toBe('ws:ip_cap_per_proxy_warning');
    expect(payload).toHaveProperty('detectedDeploymentMarkers');
    expect((payload.detectedDeploymentMarkers as string[]).includes('RAILWAY_DEPLOYMENT_ID')).toBe(
      true,
    );
  });

  it('TP-02 does NOT emit warn log when trustProxy is true (even with deployment env var)', async () => {
    const { logger } = await import('../logger.js');

    process.env.RAILWAY_DEPLOYMENT_ID = 'deploy-xyz';

    buildServerWithTrustProxy(true);

    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('TP-03 does NOT emit warn log when no deployment env vars are present', async () => {
    const { logger } = await import('../logger.js');

    // All deployment markers already deleted in beforeEach
    buildServerWithTrustProxy(false);

    expect(logger.warn).not.toHaveBeenCalled();
  });
});
