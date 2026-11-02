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
 * Telemetry never becomes a user-facing failure: malformed, oversized or
 * over-quota events are dropped silently, and a vendor outage still answers 204.
 */

/** A 4 KB event is already generous; anything larger is not ours. */
const MAX_BODY_BYTES = 4_096;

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
      .record(z.string().max(32), z.union([z.string().max(512), z.number(), z.boolean()]))
      .default({}),
  })
  .strict();

type Entry = z.infer<typeof entrySchema>;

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
function anyValue(value: string | number | boolean): Record<string, unknown> {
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

export async function POST(request: Request): Promise<Response> {
  const endpoint = process.env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT;
  if (!endpoint) return new NextResponse(null, { status: 204 });

  // Read from the request itself: no request-scope context needed, so the
  // route is testable as a plain function.
  const ip = getClientIp(request.headers);
  const quota = await limiter.limit(`weblog:${ip}`);
  if (!quota.success) return new NextResponse(null, { status: 429 });

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return new NextResponse(null, { status: 413 });

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return new NextResponse(null, { status: 400 });
  }

  const entry = entrySchema.safeParse(parsed);
  if (!entry.success) return new NextResponse(null, { status: 400 });

  try {
    await fetch(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...parseHeaderSpec(process.env.OTEL_EXPORTER_OTLP_LOGS_HEADERS),
      },
      body: otlpBody(entry.data),
      signal: AbortSignal.timeout(2_000),
    });
  } catch {
    // The vendor being down is not the player's problem.
  }

  return new NextResponse(null, { status: 204 });
}
