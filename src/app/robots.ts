import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/seo';

// Public site is indexable; the team office and every auth/app surface is not.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        '/api/', '/account', '/auth/', '/c/', '/console', '/hq', '/login',
        '/meet/', '/oauth/', '/offline', '/portal', '/workspace',
        '/live/egress', '/live/join', '/sell/dashboard', '/giveaway/admin', '/giveaway/auth', '/giveaway/join', '/giveaway/play',
        '/giveaway/tasks', '/marketplace/cart', '/marketplace/order/', '/search', '/thank-you',
      ],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
