/**
 * POST /api/log — the one place the web app holds the Axiom credential.
 *
 * The route is public by necessity, so every test below is about what it refuses
 * to do: forward without configuration, forward garbage, forward a flood, or turn
 * a vendor outage into a user-facing error.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

type POSTFn = (request: Request) => Promise<Response>;

const ENDPOINT = 'https://eu-central-1.aws.edge.example/v1/logs';
const HEADER_SPEC = 'authorization=Bearer secret-token,x-example-dataset=cryptoduels-web';

async function loadRoute(env: { endpoint?: string; headerSpec?: string } = {}): Promise<POSTFn> {
  vi.resetModules();
  vi.stubEnv('OTEL_EXPORTER_OTLP_LOGS_ENDPOINT', env.endpoint as string | undefined);
  vi.stubEnv('OTEL_EXPORTER_OTLP_LOGS_HEADERS', env.headerSpec as string | undefined);
  const mod = (await import('./route')) as { POST: POSTFn };
  return mod.POST;
}

function postJson(body: unknown, ip = '203.0.113.7'): Request {
  return new Request('https://cryptoduels.example/api/log', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify(body),
  });
}

const VALID = { event: 'ui:deposit_flow_error', level: 'error', fields: { error: 'boom' } };

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('POST /api/log', () => {
  it('LG.1 — without an endpoint it answers 204 and forwards nothing', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const POST = await loadRoute();

    const response = await POST(postJson(VALID));

    expect(response.status).toBe(204);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('LG.2 — a configured route forwards the event as an OTLP log record', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const POST = await loadRoute({ endpoint: ENDPOINT, headerSpec: HEADER_SPEC });

    const response = await POST(postJson(VALID));

    expect(response.status).toBe(204);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(ENDPOINT);
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer secret-token');
    expect((init.headers as Record<string, string>)['x-example-dataset']).toBe('cryptoduels-web');

    const sent = JSON.parse(String(init.body)) as {
      resourceLogs: { scopeLogs: { logRecords: Record<string, unknown>[] }[] }[];
    };
    const record = sent.resourceLogs[0].scopeLogs[0].logRecords[0];
    expect(record.body).toEqual({ stringValue: 'ui:deposit_flow_error' });
    expect(record.severityNumber).toBe(17);
    expect(record.attributes).toContainEqual({
      key: 'event',
      value: { stringValue: 'ui:deposit_flow_error' },
    });
  });

  it('LG.3 — an event name with characters we do not allow is refused', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const POST = await loadRoute({ endpoint: ENDPOINT });

    const response = await POST(postJson({ event: 'has spaces and <tags>', fields: {} }));

    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('LG.4 — extra top-level keys are refused, not silently dropped', async () => {
    const POST = await loadRoute({ endpoint: ENDPOINT });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 200 })));

    const response = await POST(postJson({ ...VALID, secret: 'leak' }));

    expect(response.status).toBe(400);
  });

  it('LG.5 — a body over the size cap is refused before parsing', async () => {
    const POST = await loadRoute({ endpoint: ENDPOINT });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 200 })));

    const response = await POST(
      postJson({ event: 'ui:deposit_flow_error', fields: { error: 'x'.repeat(5_000) } }),
    );

    expect(response.status).toBe(413);
  });

  it('LG.6 — malformed JSON is refused', async () => {
    const POST = await loadRoute({ endpoint: ENDPOINT });
    const request = new Request('https://cryptoduels.example/api/log', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.9' },
      body: '{not json',
    });

    expect((await POST(request)).status).toBe(400);
  });

  it('LG.7 — a vendor outage is visible to the operator, not to the player', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('vendor down')));
    const POST = await loadRoute({ endpoint: ENDPOINT, headerSpec: HEADER_SPEC });

    const response = await POST(postJson(VALID, '203.0.113.11'));

    // 5xx, not 204: the client ignores it either way, and Vercel keeps the status
    // line. Losing every log quietly is how an observability outage hides.
    expect(response.status).toBe(502);
    expect(response.headers.get('x-log-upstream-status')).toBe('network');
  });

  it('LG.8 — a flood from one address is cut off', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 200 })));
    const POST = await loadRoute({ endpoint: ENDPOINT, headerSpec: HEADER_SPEC });

    const statuses: number[] = [];
    for (let i = 0; i < 31; i++) {
      statuses.push((await POST(postJson(VALID, '198.51.100.5'))).status);
    }

    expect(statuses.slice(0, 30).every((status) => status === 204)).toBe(true);
    expect(statuses[30]).toBe(429);
  });

  it('LG.9 — numbers and booleans reach the envelope as the right OTLP variants', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const POST = await loadRoute({ endpoint: ENDPOINT, headerSpec: HEADER_SPEC });

    await POST(
      postJson({
        event: 'ui:deposit_flow_error',
        level: 'error',
        fields: { attempt: 2, latency: 0.125, retried: true },
      }),
    );

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const sent = JSON.parse(String(init.body)) as {
      resourceLogs: { scopeLogs: { logRecords: { attributes: unknown[] }[] }[] }[];
    };
    const attributes = sent.resourceLogs[0].scopeLogs[0].logRecords[0].attributes;
    expect(attributes).toContainEqual({ key: 'attempt', value: { intValue: '2' } });
    expect(attributes).toContainEqual({ key: 'latency', value: { doubleValue: 0.125 } });
    expect(attributes).toContainEqual({ key: 'retried', value: { boolValue: true } });
  });

  it('LG.10 — a vendor refusal is not mistaken for success, and says why', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ code: 401, message: 'token not supported' }), {
          status: 401,
          headers: { 'content-type': 'application/json' },
        }),
      ),
    );
    const POST = await loadRoute({ endpoint: ENDPOINT, headerSpec: HEADER_SPEC });

    // A 401 here means the token is wrong and every event is being dropped.
    const response = await POST(postJson(VALID, '203.0.113.12'));
    expect(response.status).toBe(502);
    // Three different fixes hide behind one 401: the vendor's own words tell
    // them apart.
    expect(response.headers.get('x-log-upstream-reason')).toBe('token not supported');
    // The header is how an operator tells "the vendor said no" from "we never
    // got an answer": a 401 is a wrong token, a timeout is our budget.
    expect(response.headers.get('x-log-upstream-status')).toBe('401');
  });

  it('LG.11 — a configured route without a credential fails loudly instead of dropping events', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const POST = await loadRoute({ endpoint: ENDPOINT, headerSpec: 'dataset=only-a-dataset' });

    expect((await POST(postJson(VALID, '203.0.113.13'))).status).toBe(500);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('LG.12 — another site may not spend our log quota', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const POST = await loadRoute({ endpoint: ENDPOINT, headerSpec: HEADER_SPEC });
    const request = new Request('https://cryptoduels.example/api/log', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': '203.0.113.14',
        'x-forwarded-host': 'cryptoduels.example',
        origin: 'https://evil.example',
      },
      body: JSON.stringify(VALID),
    });

    expect((await POST(request)).status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
