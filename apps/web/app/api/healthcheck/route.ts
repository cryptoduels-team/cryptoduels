/**
 * Diagnostic healthcheck route — does NOT use root layout.
 * If this returns 200 on Vercel, the problem is in the root layout.
 * If this returns 500, the problem is in module initialization.
 */
import { NextResponse } from 'next/server';

export async function GET() {
  const diagnostics: Record<string, unknown> = {
    ok: true,
    timestamp: new Date().toISOString(),
    nodeVersion: process.version,
    env: {
      NODE_ENV: process.env.NODE_ENV,
      NEXT_PUBLIC_MOCK_MODE: process.env.NEXT_PUBLIC_MOCK_MODE,
      NEXT_PUBLIC_CHAIN_ID: process.env.NEXT_PUBLIC_CHAIN_ID,
      VERCEL: process.env.VERCEL,
      VERCEL_ENV: process.env.VERCEL_ENV,
    },
  };

  // Test if imports that the root layout uses work
  try {
    const { headers } = await import('next/headers');
    const h = await headers();
    diagnostics.headersWork = true;
    diagnostics.xNonce = h.get('x-nonce') ? 'present' : 'missing';
    diagnostics.csp = h.get('Content-Security-Policy') ? 'present' : 'missing';
  } catch (e) {
    diagnostics.headersWork = false;
    diagnostics.headersError = e instanceof Error ? e.message : String(e);
  }

  return NextResponse.json(diagnostics);
}
