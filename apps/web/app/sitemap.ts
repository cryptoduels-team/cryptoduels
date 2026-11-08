import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/shared/lib/site-metadata';

/**
 * Only indexable public pages are listed. Routes under `(app)` and
 * `(matchmaking)` inherit `noindex` from `privateRouteMetadata` unless the page
 * opts out (`/games`, `/practica`); listing a noindexed route would ask crawlers
 * to fetch pages that refuse indexing.
 *
 * `lastModified` is deliberately absent: the only date available at build time is
 * the build itself, which is not a content-change date. Google's guidance is to
 * omit `lastmod` unless it is consistently and verifiably accurate.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: SITE_URL,
      changeFrequency: 'weekly',
      priority: 1.0,
    },
    {
      url: `${SITE_URL}/games`,
      changeFrequency: 'weekly',
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/practica`,
      changeFrequency: 'monthly',
      priority: 0.6,
    },
    {
      url: `${SITE_URL}/accesibilidad`,
      changeFrequency: 'yearly',
      priority: 0.4,
    },
    {
      url: `${SITE_URL}/privacy`,
      changeFrequency: 'yearly',
      priority: 0.3,
    },
    {
      url: `${SITE_URL}/terms`,
      changeFrequency: 'yearly',
      priority: 0.3,
    },
  ];
}
