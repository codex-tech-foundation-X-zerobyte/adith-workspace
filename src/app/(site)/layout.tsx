import Link from 'next/link';
import Logo from '@/components/Logo';
import SiteNav from '@/components/SiteNav';
import CookieBanner from '@/components/CookieBanner';
import { footerGroup, footerConnect } from '@/lib/site';
import { PUBLIC_PAGES, SITE_URL } from '@/lib/seo';

const Mark = () => <Logo size={22} />;


// Organization / WebSite / SiteNavigationElement structured data: the
// consistent names + URLs Google uses when it builds sitelinks.
const structuredData = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization', '@id': `${SITE_URL}/#organization`, name: 'ADITH',
      alternateName: 'Advancing Digital Innovation Through Humanity', url: `${SITE_URL}/`,
      subOrganization: [
        { '@type': 'Organization', name: 'Sephry Tech Corp' },
        { '@type': 'Organization', name: 'Sterling Technologies' },
        { '@type': 'Organization', name: 'Rizzbase' },
      ],
    },
    { '@type': 'WebSite', '@id': `${SITE_URL}/#website`, name: 'ADITH', url: `${SITE_URL}/`, publisher: { '@id': `${SITE_URL}/#organization` } },
    { '@type': 'SiteNavigationElement', name: PUBLIC_PAGES.map((p) => p.name), url: PUBLIC_PAGES.map((p) => `${SITE_URL}${p.path === '/' ? '/' : p.path}`) },
  ],
};

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }} />
      <SiteNav />
      {children}
      <footer className="fbar">
        <div className="w" style={{ paddingTop: 44, paddingBottom: 26 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 40, justifyContent: 'space-between' }}>
            <div style={{ maxWidth: 300 }}><Link className="logo" href="/"><Mark />ADITH</Link><p className="mut" style={{ fontSize: 14, lineHeight: 1.6, margin: '12px 0 0' }}>Advancing Digital Innovation Through Humanity.</p></div>
            <div style={{ display: 'flex', gap: 56, flexWrap: 'wrap' }}>
              <div className="fc"><div className="mono" style={{ marginBottom: 8 }}>Group</div>{footerGroup.map(([l, h]) => <Link key={h} href={h}>{l}</Link>)}</div>
              <div className="fc"><div className="mono" style={{ marginBottom: 8 }}>Connect</div>{footerConnect.map(([l, h]) => <Link key={h} href={h}>{l}</Link>)}</div>
            </div>
          </div>
          <div className="mut" style={{ marginTop: 34, fontSize: 13 }}>&copy; 2026 ADITH. All rights reserved.</div>
        </div>
      </footer>
      <CookieBanner />
    </>
  );
}
