import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createDistributedLimiter, getClientIp } from '@/shared/lib/rate-limit';

/**
 * Browser telemetry sink.
 *
 * The worker ships its logs to Axiom over OTLP; the browser cannot, because the
 * credential would be public. This route is the only place the web app holds it:
 * the client posts an event here, and the server forwards it.
 *
 * Without `OTEL_EXPORTER_OTLP_LOGS_ENDPOINT` the route is a no-op that answers
 * 204 — local development and previews need no vendor account.
 *
 * The player never sees a failure here: the client fires and forgets. But the
 * *operator* must be able to see one, so a misconfiguration or a vendor refusal
 * answers 5xx instead of a silent 204. That status line in the Vercel log is the
 * only signal that logs are being lost, and losing them quietly is how an
 * observability outage hides.
 */

/** A 4 KB event is already generous; anything larger is not ours. */
const MAX_BODY_BYTES = 4_096;
/** Long enough for `error.cause.context`, short enough to stay OTLP-friendly. */
const MAX_FIELD_KEY = 64;
/** The vendor gets two seconds; a slow log is not worth a slow response. */
const OTEL_TIMEOUT_MS = 2_000;

/** 30 events per minute per IP: enough to describe a failing flow, not to flood. */
const limiter = createDistributedLimiter({ limit: 30, windowMs: 60_000, name: 'weblog' });

const SEVERITY = { error: 17, warn: 13, info: 9 } as const;

const entrySchema = z
  .object({
    event: z
      .string()
      .min(1)
      .max(64)
      .regex(/^[A-Za-z0-9:_.-]+$/, 'event names are letters, digits and : _ . -'),
    level: z.enum(['error', 'warn', 'info']).default('error'),
    fields: z
      .record(
        z.string().max(MAX_FIELD_KEY),
        z.union([z.string().max(512), z.number(), z.boolean()]),
      )
      .default({}),
  })
  .strict();

type Entry = z.infer<typeof entrySchema>;

/** OTLP `AnyValue`: exactly one variant, never an open record. */
type OtlpAnyValue =
  | { stringValue: string }
  | { intValue: string }
  | { doubleValue: number }
  | { boolValue: boolean };

/** Nothing here is cacheable: a cached 429 would bypass the limiter, a cached
 * 204 would swallow the next event. */
function answer(status: number, extra: Record<string, string> = {}): NextResponse {
  return new NextResponse(null, {
    status,
    headers: { 'cache-control': 'no-store', ...extra },
  });
}

/** `k=v,k=v` from the environment into header pairs. */
function parseHeaderSpec(spec: string | undefined): Record<string, string> {
  if (!spec) return {};
  const out: Record<string, string> = {};
  for (const pair of spec.split(',')) {
    const at = pair.indexOf('=');
    if (at === -1) continue;
    const key = pair.slice(0, at).trim();
    const value = pair.slice(at + 1).trim();
    if (key && value) out[key] = value;
  }
  return out;
}

/** OTLP AnyValue for a primitive. */
function anyValue(value: string | number | boolean): OtlpAnyValue {
  if (typeof value === 'boolean') return { boolValue: value };
  if (typeof value === 'number') {
    return Number.isInteger(value) ? { intValue: String(value) } : { doubleValue: value };
  }
  return { stringValue: value };
}

/** One log record in the OTLP/HTTP JSON envelope. */
function otlpBody(entry: Entry): string {
  return JSON.stringify({
    resourceLogs: [
      {
        resource: {
          attributes: [{ key: 'service.name', value: { stringValue: 'cryptoduels-web' } }],
        },
        scopeLogs: [
          {
            scope: { name: 'web' },
            logRecords: [
              {
                timeUnixNano: `${BigInt(Date.now()) * 1_000_000n}`,
                severityNumber: SEVERITY[entry.level],
                severityText: entry.level.toUpperCase(),
                body: { stringValue: entry.event },
                attributes: [
                  { key: 'event', value: { stringValue: entry.event } },
                  ...Object.entries(entry.fields).map(([key, value]) => ({
                    key,
                    value: anyValue(value),
                  })),
                ],
              },
            ],
          },
        ],
      },
    ],
  });
}

/** Same-origin only: without this, any page can spend our log quota.
 *
 * Browsers always send `Origin` on a cross-origin POST, so an absent header is a
 * same-origin navigation-free request (or a test), and an empty one is treated as
 * absent rather than trusted.
 */
function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/**
 * The vendor's own explanation, reduced to the field that names the problem.
 *
 * Axiom distinguishes "auth token not provided", "token not supported" (wrong
 * kind of token) and "token invalid" (right shape, no such token) — three
 * different fixes behind one 401. Only the message is kept: never echo a
 * response body back to a caller.
 */
async function upstreamReason(response: Response): Promise<string> {
  try {
    const text = await response.text();
    const parsed: unknown = JSON.parse(text);
    const message =
      typeof parsed === 'object' && parsed !== null && 'message' in parsed
        ? String((parsed as { message: unknown }).message)
        : '';
    return message.replace(/[^A-Za-z0-9 :.,'-]/g, '').slice(0, 120) || 'unspecified';
  } catch {
    return 'unreadable';
  }
}

export async function POST(request: Request): Promise<Response> {
  const endpoint = process.env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT;
  if (!endpoint) return answer(204);

  if (!isSameOrigin(request)) return answer(403);

  const ip = getClientIp(request.headers);
  const quota = await limiter.limit(`weblog:${ip}`);
  if (!quota.success) return answer(429);

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return answer(413);

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return answer(400);
  }

  const entry = entrySchema.safeParse(parsed);
  if (!entry.success) return answer(400);

  // A missing credential is a misconfiguration, not an outage: say so once here
  // instead of letting every event die against the vendor and stay silent.
  const authHeaders = parseHeaderSpec(process.env.OTEL_EXPORTER_OTLP_LOGS_HEADERS);
  if (!authHeaders.authorization) return answer(500);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...authHeaders },
      body: otlpBody(entry.data),
      signal: AbortSignal.timeout(OTEL_TIMEOUT_MS),
    });
    if (!response.ok) {
      return answer(502, {
        'x-log-upstream-status': String(response.status),
        'x-log-upstream-reason': await upstreamReason(response),
      });
    }
  } catch (error) {
    // The vendor being down is not the player's problem, but the 502 below is
    // how the operator learns about it. The header separates "the vendor said
    // no" from "we never got an answer", which are different people's problems:
    // a 401 is a wrong token, a timeout is our budget.
    return answer(502, {
      'x-log-upstream-status':
        error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'network',
    });
  }

  return answer(204);
}
