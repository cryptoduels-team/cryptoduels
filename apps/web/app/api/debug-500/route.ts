/**
 * Temporary debug route to diagnose 500 errors on Vercel.
 * @security REMOVE after debugging — exposes env info.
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

  // Test headers
  try {
    const { headers } = await import('next/headers');
    const h = await headers();
    diagnostics.headersWork = true;
    diagnostics.xNonce = h.get('x-nonce') ? 'present' : 'missing';
  } catch (e) {
    diagnostics.headersWork = false;
    diagnostics.headersError = e instanceof Error ? e.stack : String(e);
  }

  // Test that env.ts loads
  try {
    const { IS_MOCK_MODE } = await import('@/shared/lib/env');
    diagnostics.IS_MOCK_MODE = IS_MOCK_MODE;
  } catch (e) {
    diagnostics.envError = e instanceof Error ? e.stack : String(e);
  }

  return NextResponse.json(diagnostics);
}
