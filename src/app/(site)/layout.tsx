import Link from 'next/link';
import Logo from '@/components/Logo';
import SiteNav from '@/components/SiteNav';
import CookieBanner from '@/components/CookieBanner';
import { footerGroup, footerConnect } from '@/lib/site';

const Mark = () => <Logo size={22} />;

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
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
