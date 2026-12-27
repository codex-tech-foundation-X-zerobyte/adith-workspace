import { pageMetadata } from '@/lib/seo';
import Link from 'next/link';

export const metadata = pageMetadata('Privacy and Terms — ADITH', 'ADITH privacy, terms, cookies and accessibility information for this website.', '/legal');
const T: Record<string, string[]> = {
  Privacy: ['Information we collect', 'How we use information', 'Job applications and CVs', 'Retention and deletion', 'Your rights', 'Contact'],
  Terms: ['Acceptance of terms', 'Use of this website', 'Accounts and access', 'Intellectual property', 'Limits of liability', 'Changes to these terms'],
  Cookies: ['What cookies are', 'Cookies we use', 'Managing your choices'],
  Accessibility: ['Our commitment', 'Standards we follow', 'Known limitations', 'Feedback and contact'],
};
const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-');

// Legal board: tabs, a contents list and the sections. The wording must come from qualified legal counsel, so each section says it is being prepared.
export default async function Legal({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const sp = await searchParams, tab = sp.t && T[sp.t] ? sp.t : 'Privacy';
  return (
    <div className="w">
      <div style={{ padding: '88px 0 40px' }}>
        <div className="mono kick hd">Legal</div>
        <h1 className="hd" style={{ fontSize: 'clamp(44px,6.4vw,80px)', lineHeight: 1.02, marginTop: 20, animationDelay: '.1s' }}>Privacy and <span style={{ color: 'var(--ac)' }}>terms</span></h1>
        <p className="hd mut" style={{ fontSize: 19, lineHeight: 1.6, maxWidth: 580, margin: '24px 0 0', animationDelay: '.2s' }}>How ADITH handles your information and the rules for using this website.</p>
      </div>
      <div className="cpg" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', paddingBottom: 36 }}>{Object.keys(T).map((n) => <Link key={n} href={`/legal?t=${n}`} className={`pill${n === tab ? ' on' : ''}`}>{n}</Link>)}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 64, paddingBottom: 96, alignItems: 'flex-start' }}>
        <nav aria-label="Contents" style={{ flex: '0 0 220px', position: 'sticky', top: 24 }}><div className="mono mut" style={{ marginBottom: 14 }}>Contents</div><div style={{ display: 'grid', gap: 12, fontSize: 14 }}>{T[tab].map((s) => <a key={s} href={`#${slug(s)}`} className="mut toc">{s}</a>)}</div></nav>
        <article style={{ flex: '1 1 560px', maxWidth: 720 }}>
          <p className="mut" style={{ fontSize: 14, margin: '0 0 8px' }}>These pages are being prepared with our legal advisers and will be published here.</p>
          {T[tab].map((s) => <section key={s} id={slug(s)} style={{ scrollMarginTop: 24 }}><h2 style={{ fontSize: 28, margin: '40px 0 12px' }}>{s}</h2><p className="mut" style={{ fontSize: 16, lineHeight: 1.7, margin: 0 }}>This section is being prepared.</p></section>)}
        </article>
      </div>
    </div>
  );
}
