/**
 * Debug route to inspect baked-in NEXT_PUBLIC_* values at runtime.
 *
 * @security Only returns values in non-production environments.
 * In production, returns a redacted summary (set/not-set) to prevent
 * information disclosure while still enabling diagnosis.
 */
export function GET() {
  const isProd = process.env.NODE_ENV === 'production';

  if (isProd) {
    // In production: only reveal whether vars are set, not their values
    return Response.json({
      note: 'Production mode — values redacted. Check Vercel dashboard.',
      VAULT_ADDRESS: process.env.NEXT_PUBLIC_VAULT_ADDRESS ? 'SET' : 'NOT_SET',
      USDC_ADDRESS: process.env.NEXT_PUBLIC_USDC_ADDRESS ? 'SET' : 'NOT_SET',
      CHAIN_ID: process.env.NEXT_PUBLIC_CHAIN_ID ? 'SET' : 'NOT_SET',
      MOCK_MODE: process.env.NEXT_PUBLIC_MOCK_MODE ? 'SET' : 'NOT_SET',
      WAYPOINT_CLIENT_ID: process.env.NEXT_PUBLIC_WAYPOINT_CLIENT_ID ? 'SET' : 'NOT_SET',
      WC_PROJECT_ID: process.env.NEXT_PUBLIC_WC_PROJECT_ID ? 'SET' : 'NOT_SET',
      WS_URL: process.env.NEXT_PUBLIC_WS_URL ? 'SET' : 'NOT_SET',
    });
  }

  // Non-production: full values for debugging
  return Response.json({
    VAULT_ADDRESS: process.env.NEXT_PUBLIC_VAULT_ADDRESS ?? 'NOT_SET',
    USDC_ADDRESS: process.env.NEXT_PUBLIC_USDC_ADDRESS ?? 'NOT_SET',
    CHAIN_ID: process.env.NEXT_PUBLIC_CHAIN_ID ?? 'NOT_SET',
    MOCK_MODE: process.env.NEXT_PUBLIC_MOCK_MODE ?? 'NOT_SET',
    WAYPOINT_CLIENT_ID: process.env.NEXT_PUBLIC_WAYPOINT_CLIENT_ID ? '[REDACTED]' : 'NOT_SET',
    WC_PROJECT_ID: process.env.NEXT_PUBLIC_WC_PROJECT_ID ? '[REDACTED]' : 'NOT_SET',
    WS_URL: process.env.NEXT_PUBLIC_WS_URL ?? 'NOT_SET',
    NODE_ENV: process.env.NODE_ENV,
    VERCEL_ENV: process.env.VERCEL_ENV ?? 'NOT_SET',
  });
}
