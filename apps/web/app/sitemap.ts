import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/shared/lib/site-metadata';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: SITE_URL,
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 1.0,
    },
  ];
}
