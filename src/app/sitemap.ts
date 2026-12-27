import type { MetadataRoute } from 'next';
import { PUBLIC_PAGES, SITE_URL } from '@/lib/seo';

export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PAGES.map((p) => ({
    url: `${SITE_URL}${p.path === '/' ? '/' : p.path}`,
    changeFrequency: p.path === '/live' || p.path === '/blog' ? 'daily' : 'weekly',
    priority: p.path === '/' ? 1 : 0.8,
  }));
}
