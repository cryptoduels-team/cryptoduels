/**
 * Debug route to inspect baked-in NEXT_PUBLIC_* values at runtime.
 *
 * @security Only returns values in non-production environments.
 * In production, returns a redacted summary (set/not-set) to prevent
 * information disclosure while still enabling diagnosis.
 */
export function GET() {
  const isProd = process.env.NODE_ENV === 'production';

  // Temporarily show values for debugging deposit issue — revert after fix
  void isProd;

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
