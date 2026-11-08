import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/shared/lib/site-metadata';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/api/', '/lobby/', '/wallet/', '/history/', '/matchmaking/', '/duel/'],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
