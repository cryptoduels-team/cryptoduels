import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/api/', '/lobby/', '/wallet/', '/matchmaking/', '/duel/'],
      },
    ],
    sitemap: 'https://cryptoduels.gg/sitemap.xml',
  };
}
