/**
 * Feature flags — env-based incremental migration flags (rds-08).
 * Enable features by setting NEXT_PUBLIC_FEATURE_FLAGS="flag1,flag2" in .env.
 * Unknown flags return false (deny-by-default).
 */
export function isFeatureEnabled(flag: string): boolean {
  const envFlags = process.env.NEXT_PUBLIC_FEATURE_FLAGS;
  if (!envFlags) return false;
  return envFlags
    .split(',')
    .map((f) => f.trim())
    .includes(flag);
}
