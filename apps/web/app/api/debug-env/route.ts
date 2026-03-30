/**
 * Debug route to inspect baked-in NEXT_PUBLIC_* values at runtime.
 *
 * @security Returns set/not-set status ONLY. Never exposes actual values.
 * Safe for production — no information disclosure risk.
 */
export function GET() {
  return Response.json({
    VAULT_ADDRESS: process.env.NEXT_PUBLIC_VAULT_ADDRESS ? 'SET' : 'NOT_SET',
    USDC_ADDRESS: process.env.NEXT_PUBLIC_USDC_ADDRESS ? 'SET' : 'NOT_SET',
    CHAIN_ID: process.env.NEXT_PUBLIC_CHAIN_ID ? 'SET' : 'NOT_SET',
    MOCK_MODE: process.env.NEXT_PUBLIC_MOCK_MODE ? 'SET' : 'NOT_SET',
    WAYPOINT_CLIENT_ID: process.env.NEXT_PUBLIC_WAYPOINT_CLIENT_ID ? 'SET' : 'NOT_SET',
    WC_PROJECT_ID: process.env.NEXT_PUBLIC_WC_PROJECT_ID ? 'SET' : 'NOT_SET',
    WS_URL: process.env.NEXT_PUBLIC_WS_URL ? 'SET' : 'NOT_SET',
    NODE_ENV: process.env.NODE_ENV,
    VERCEL_ENV: process.env.VERCEL_ENV ?? 'NOT_SET',
  });
}
