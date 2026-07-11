import { SITE_URL } from './site-metadata';

/** Organization schema for AI citation signals (seo-03, seo-11) */
export function organizationSchema() {
  return {
    '@type': 'Organization' as const,
    name: 'CryptoDuels',
    url: SITE_URL,
    sameAs: [
      'https://github.com/cryptoduels',
      'https://x.com/cryptoduels',
    ],
  };
}

/** WebSite schema for rich search results */
export function websiteSchema() {
  return {
    '@type': 'WebSite' as const,
    name: 'CryptoDuels',
    url: SITE_URL,
  };
}
