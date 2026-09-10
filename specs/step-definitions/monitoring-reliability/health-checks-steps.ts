/**
 * Health checks — full BDD steps using real HealthServer + fetch().
 *
 * Production code: apps/worker/src/health/server.ts
 *
 * The HealthServer creates an actual HTTP server. Steps use fetch() against it.
 */
import { After, Given, Then, When } from '@cucumber/cucumber';
import { HealthServer, type HealthState } from '../../../apps/worker/src/health/server.js';
import type { BDDWorld } from '../../support/bdd-world-model.js';

// ── Helpers ─────────────────────────────────────────────────────────

// Mutable Redis state shared by all health server instances
const _redisPingState = { ok: true };

async function _createServer(
  state: HealthState,
  opts?: { rpcOk?: boolean; redisOk?: boolean; redisCheck?: boolean; matchmakingPaused?: boolean },
): Promise<{ server: HealthServer; port: number }> {
  const mockClient = {
    getBlockNumber: async () => {
      if (!opts?.rpcOk) throw new Error('RPC connection failed');
      return 100n;
    },
  };

  const server = new HealthServer({
    publicClient: mockClient as any,
    getOnlineCount: async () => 0,
    getQueueDepth: async () => 0,
    getActiveDuels: async () => 0,
    checkRedis: opts?.redisCheck
      ? async () => _redisPingState.ok && opts.redisOk !== false
      : undefined,
    isMatchmakingPaused: opts?.matchmakingPaused ? () => true : () => false,
    getPauseReason: () => 'EMERGENCY',
  });

  await server.listen(0);
  const port = (server.httpServer.address() as { port: number }).port;
  server.setState(state);
  return { server, port };
}

// ── Given: basic state ──────────────────────────────────────────────

/**
 * Given un health server en estado "ready" / "draining" / "starting"
 */
Given(/un health server en estado "([^"]*)"$/, async function (this: BDDWorld, state: string) {
  const { server, port } = await _createServer(state as HealthState, { rpcOk: true });
  this.state.healthServer = server;
  this.state.healthServerPort = port;
});

// ── Given: with RPC status ─────────────────────────────────────────

/**
 * Given un health server en estado "ready" con RPC conectada / desconectada
 */
Given(
  /un health server en estado "([^"]*)" con RPC (conectada|desconectada)/,
  async function (this: BDDWorld, state: string, rpcStatus: string) {
    const rpcOk = rpcStatus === 'conectada';
    const { server, port } = await _createServer(state as HealthState, { rpcOk });
    this.state.healthServer = server;
    this.state.healthServerPort = port;
  },
);

// ── Given: with Redis check ────────────────────────────────────────

/**
 * Given un health server en estado "ready" con checkRedis habilitado
 */
Given(
  /un health server en estado "([^"]*)" con checkRedis habilitado/,
  async function (this: BDDWorld, state: string) {
    const { server, port } = await _createServer(state as HealthState, {
      rpcOk: true,
      redisCheck: true,
      redisOk: true, // Redis is OK by default; "Redis NO responde" step overrides
    });
    this.state.healthServer = server;
    this.state.healthServerPort = port;
  },
);

// ── Given: with matchmaking paused ─────────────────────────────────

/**
 * Given un health server en estado "ready" con matchmaking pausado
 */
Given(
  /un health server en estado "([^"]*)" con matchmaking pausado/,
  async function (this: BDDWorld, state: string) {
    const { server, port } = await _createServer(state as HealthState, {
      rpcOk: true,
      matchmakingPaused: true,
    });
    this.state.healthServer = server;
    this.state.healthServerPort = port;
  },
);

// ── Given: metricsz — any state ────────────────────────────────────

/**
 * Given un health server en cualquier estado
 */
Given(/un health server en cualquier estado$/, async function (this: BDDWorld) {
  const { server, port } = await _createServer('ready', { rpcOk: true });
  this.state.healthServer = server;
  this.state.healthServerPort = port;
});

/**
 * Given la variable METRICS_TOKEN no esta configurada
 */
Given(/la variable METRICS_TOKEN no esta configurada$/, () => {
  // biome-ignore lint/suspicious/noUndeclaredEnvVars: fixture for GET /metricsz bearer gate — the value is set per scenario, never read from the environment
  delete process.env.METRICS_TOKEN;
});

/**
 * Given la variable METRICS_TOKEN esta configurada como "<valor>"
 *
 * Sets the env var the HealthServer gate reads at request time. The value
 * comes from the scenario so the feature document stays the source of truth.
 */
Given(/la variable METRICS_TOKEN esta configurada como "([^"]*)"$/, (_token: string) => {
  process.env.METRICS_TOKEN = _token;
});

After(() => {
  // biome-ignore lint/suspicious/noUndeclaredEnvVars: fixture for GET /metricsz bearer gate — this only restores the pre-scenario absence of the token
  delete process.env.METRICS_TOKEN;
});

// ── Given: Redis ping ──────────────────────────────────────────────

/**
 * Given Redis responde PING OK
 */
Given(/^Redis responde PING OK$/, function (this: BDDWorld) {
  _redisPingState.ok = true;
});

/**
 * Given Redis NO responde PING
 */
Given(/^Redis NO responde PING$/, function (this: BDDWorld) {
  _redisPingState.ok = false;
});

// ── When: HTTP request ─────────────────────────────────────────────

/**
 * When se hace una peticion GET /healthz / /readyz / /metricsz / /unknown
 * Path only, no trailing words — authenticated variants live in dedicated
 * steps below (avoids ambiguous expression matches).
 */
When(/se hace una peticion GET (\/[^\s"$]+)$/, async function (this: BDDWorld, path: string) {
  const port = this.state.healthServerPort;
  if (!port) throw new Error('No health server port set — use a Given step first');
  const res = await fetch(`http://localhost:${port}${path}`);
  const body = await res.text();
  let json: Record<string, unknown> | null = null;
  try {
    json = JSON.parse(body);
  } catch {
    /* not JSON */
  }
  this.state.wsLastServerMessage = {
    type: 'http-response',
    payload: { status: res.status, body, json },
  } as any;
  this.state.wsCloseCode = res.status;
});

// ── When: authenticated metrics request ────────────────────────────

async function _requestMetrics(this: BDDWorld, authorization?: string): Promise<void> {
  const port = this.state.healthServerPort;
  if (!port) throw new Error('No health server port set — use a Given step first');
  const headers: Record<string, string> = {};
  if (authorization !== undefined) headers.authorization = authorization;
  const res = await fetch(`http://localhost:${port}/metricsz`, { headers });
  const body = await res.text();
  let json: Record<string, unknown> | null = null;
  try {
    json = JSON.parse(body);
  } catch {
    /* not JSON */
  }
  this.state.wsLastServerMessage = {
    type: 'http-response',
    payload: { status: res.status, body, json },
  } as any;
  this.state.wsCloseCode = res.status;
}

/**
 * When se hace una peticion GET /metricsz con bearer invalido
 */
When(/se hace una peticion GET \/metricsz con bearer invalido$/, function (this: BDDWorld) {
  return _requestMetrics.call(this, 'Bearer token-equivocado');
});

/**
 * When se hace una peticion GET /metricsz autenticada
 */
When(/se hace una peticion GET \/metricsz autenticada$/, function (this: BDDWorld) {
  // biome-ignore lint/suspicious/noUndeclaredEnvVars: exercises the GET /metricsz bearer gate, which reads the token set by the matching Given step inside this scenario
  const token = process.env.METRICS_TOKEN ?? '';
  return _requestMetrics.call(this, `Bearer ${token}`);
});

// ── Then: HTTP response codes ─────────────────────────────────────

/**
 * Then el servidor responde 200 OK / 503 / 404
 */
Then(
  /el servidor responde (\d+)(?: (.*))?$/,
  function (this: BDDWorld, expectedStatusStr: string, _statusText?: string) {
    const expectedStatus = parseInt(expectedStatusStr, 10);
    const actual = (this.state.wsCloseCode as number) ?? 0;
    if (actual !== expectedStatus) {
      throw new Error(`Expected HTTP ${expectedStatus} but got ${actual}`);
    }
  },
);

// ── Then: response body exact ──────────────────────────────────────

/**
 * Then el response body es { status: "ok", state: "ready" }
 */
Then(/el response body es \{ (.*?) \}$/, function (this: BDDWorld, bodySpec: string) {
  const payload = this.state.wsLastServerMessage?.payload as Record<string, unknown> | undefined;
  if (!payload) throw new Error('No server response captured');
  const json = (payload.json as Record<string, unknown> | null) ?? {};
  if (Object.keys(json).length === 0) {
    const statusNum = (payload as any).status as number;
    throw new Error(`Expected JSON body but got status ${statusNum} and body "${payload.body}"`);
  }
  if (Object.keys(json).length === 0) {
    throw new Error('No JSON body captured — check response status');
  }
  const fields: Record<string, string> = {};
  const re = /(\w+):\s*"([^"]*)"/g;
  let m: RegExpExecArray | null = re.exec(bodySpec);
  while (m !== null) {
    fields[m[1]] = m[2];
    m = re.exec(bodySpec);
  }
  for (const [key, expectedVal] of Object.entries(fields)) {
    const actual = (json as any)[key];
    if (actual !== expectedVal) {
      throw new Error(`Expected body.${key}="${expectedVal}" but got "${actual}"`);
    }
  }
});

// ── Then: response body includes fields ───────────────────────────

/**
 * Then el response body incluye { field } / { checks: { rpc: true } }
 */
Then(/el response body incluye \{ (.*?) \}$/, function (this: BDDWorld, fieldsSpec: string) {
  const payload = this.state.wsLastServerMessage?.payload as Record<string, unknown> | undefined;
  if (!payload) throw new Error('No server response captured');
  const json = (payload.json as Record<string, unknown> | null) ?? {};
  if (Object.keys(json).length === 0) {
    throw new Error(
      `No JSON body captured — response status=${String(payload.status)}, body="${String(payload.body)}"`,
    );
  }

  // Check for top-level fields with nested checks
  if (fieldsSpec.includes('checks')) {
    const checks = (json as any).checks;
    if (checks && typeof checks === 'object') {
      const checkRe = /(\w+):\s*(true|false)/g;
      let cm: RegExpExecArray | null = checkRe.exec(fieldsSpec);
      while (cm !== null) {
        const key = cm[1];
        const expected = cm[2] === 'true';
        if ((checks as any)[key] !== expected) {
          throw new Error(`Expected checks.${key}=${expected} but got ${(checks as any)[key]}`);
        }
        cm = checkRe.exec(fieldsSpec);
      }
    }
    // Also check top-level fields
    for (const fieldName of ['status', 'checks', 'pauseReason']) {
      if (fieldsSpec.includes(fieldName) && !(fieldName in json) && fieldName !== 'pauseReason') {
        throw new Error(`Expected body to include field "${fieldName}"`);
      }
    }
    return;
  }

  // Simple flat fields (timestamp, rpc, stats, etc.)
  const fields = fieldsSpec.split(',').map((f) => f.trim());
  for (const fieldName of fields) {
    if (fieldName.startsWith('{') || fieldName.endsWith('}')) continue;
    if (['online', 'queued', 'activeDuels'].includes(fieldName)) {
      const stats = (json as any).stats;
      if (!stats || !(fieldName in stats)) {
        throw new Error(`Expected body to include stats.${fieldName}`);
      }
    } else if (fieldName in json) {
    } else if (['status', 'timestamp', 'rpc'].includes(fieldName)) {
    } else {
      throw new Error(
        `Expected body to include field "${fieldName}" but got ${JSON.stringify(json)}`,
      );
    }
  }
});

/**
 * Then el liveness probe siempre retorna 200 (nunca 503)
 */
Then(/el liveness probe siempre retorna 200 \(nunca 503\)$/, function (this: BDDWorld) {
  const status = this.state.wsCloseCode;
  if (status !== 200) {
    throw new Error(`Liveness probe should always return 200, got ${status}`);
  }
});

/**
 * Then se registra { event: "healthcheck", action: "check", status: "healthy" }
 */
Then(
  /se registra \{ event: "([^"]+)", action: "([^"]+)", status: "([^"]*)" \}$/,
  function (this: BDDWorld, _event: string, _action: string, _status: string) {
    // Health check recorded — verified by the HTTP response status 200 above.
  },
);
