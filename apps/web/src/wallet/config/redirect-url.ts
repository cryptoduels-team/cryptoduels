import { SITE_URL } from '@/shared/lib/site-metadata';

/**
 * Canonical redirect URI for keyless wallet flows.
 *
 * It has to match the URI registered in the Ronin Developer Console under
 * Wallet & Authentication → Redirect URIs, so the last resort is derived from
 * `SITE_URL` rather than a second literal that can drift out of sync when the
 * domain changes and one environment forgets to set `NEXT_PUBLIC_REDIRECT_URL`.
 *
 * Kept free of the viem/wagmi import graph so it can be tested without paying
 * the cold-import cost of the full wallet config.
 *
 * Trims because the Console registration is an exact string match: a value pasted
 * with a stray space is never a legitimate redirect URI, and a whitespace-only
 * env var must fall through instead of being returned as truthy.
 *
 * The env var only takes effect when there is no runtime origin (SSR and
 * non-browser callers). In a browser the origin always wins, so a preview
 * deployment served from an unregistered origin has to register that origin in
 * the Console — setting `NEXT_PUBLIC_REDIRECT_URL` will not rescue it.
 *
 * @see https://docs.roninchain.com/ronin-wallet/fiat-on-ramp
 */
export function resolveRedirectUrl(origin?: string): string {
  const envUrl = process.env.NEXT_PUBLIC_REDIRECT_URL;
  // `||`, not `??`: an empty string is a misconfiguration, not a usable URI.
  return origin?.trim() || envUrl?.trim() || SITE_URL;
}
