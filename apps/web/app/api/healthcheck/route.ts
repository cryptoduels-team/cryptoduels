/**
 * Diagnostic healthcheck route — does NOT use root layout.
 * If this returns 200 on Vercel, the problem is in the root layout.
 * If this returns 500, the problem is in module initialization.
 */
import { NextResponse } from 'next/server';
import { webEnv } from '@/config/env.server';

export async function GET() {
  const isProd = process.env.NODE_ENV === 'production';

  const diagnostics: Record<string, unknown> = {
    ok: true,
    timestamp: new Date().toISOString(),
  };

  // In production, omit environment details to prevent information disclosure.
  // Only expose diagnostics in non-production environments for debugging.
  if (!isProd) {
    diagnostics.nodeVersion = process.version;
    diagnostics.env = {
      NODE_ENV: process.env.NODE_ENV,
      NEXT_PUBLIC_MOCK_MODE: webEnv.NEXT_PUBLIC_MOCK_MODE,
      NEXT_PUBLIC_CHAIN_ID: webEnv.NEXT_PUBLIC_CHAIN_ID,
      VERCEL: process.env.VERCEL,
      VERCEL_ENV: process.env.VERCEL_ENV,
    };
  }

  // Test if imports that the root layout uses work.
  // In production, only report pass/fail — no header names or error messages.
  try {
    const { headers } = await import('next/headers');
    const h = await headers();
    diagnostics.headersWork = true;
    if (!isProd) {
      diagnostics.xNonce = h.get('x-nonce') ? 'present' : 'missing';
      diagnostics.csp = h.get('Content-Security-Policy') ? 'present' : 'missing';
    }
  } catch (e) {
    diagnostics.headersWork = false;
    if (!isProd) {
      diagnostics.headersError = e instanceof Error ? e.message : String(e);
    }
  }

  return NextResponse.json(diagnostics);
}
