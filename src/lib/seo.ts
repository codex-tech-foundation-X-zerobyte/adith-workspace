import type { Metadata } from 'next';

// One place for public-page SEO so titles, canonicals and Open Graph stay
// consistent (that consistency is what Google sitelinks are built from).
// The team office (workspace, HQ, company floors, account, auth) is private
// and stays noindex — see the layout in each private segment.
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://adith-workspace.vercel.app').replace(/\/$/, '');

export const PUBLIC_PAGES = [
  { path: '/', name: 'ADITH' },
  { path: '/services', name: 'Services' },
  { path: '/companies', name: 'Companies' },
  { path: '/work', name: 'Our work' },
  { path: '/marketplace', name: 'Marketplace' },
  { path: '/about', name: 'About ADITH' },
  { path: '/blog', name: 'News' },
  { path: '/careers', name: 'Careers' },
  { path: '/live', name: 'ADITH Live' },
  { path: '/giveaway', name: 'Waitlist & Giveaway' },
  { path: '/team', name: 'Team' },
  { path: '/partners', name: 'Partners' },
  { path: '/press', name: 'Press' },
  { path: '/faq', name: 'FAQ' },
  { path: '/contact', name: 'Contact' },
  { path: '/legal', name: 'Privacy and terms' },
  { path: '/sell', name: 'Sell on ADITH' },
] as const;

export function pageMetadata(title: string, description: string, path: string): Metadata {
  const url = `${SITE_URL}${path === '/' ? '/' : path}`;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    robots: { index: true, follow: true },
    openGraph: {
      type: 'website', siteName: 'ADITH', url, title, description,
      images: [{ url: `${SITE_URL}/icons/512`, width: 512, height: 512, type: 'image/png', alt: 'ADITH' }],
    },
    twitter: { card: 'summary', title, description, images: [`${SITE_URL}/icons/512`] },
  };
}

export const NOINDEX: Metadata = { robots: { index: false, follow: false } };
