import { pageMetadata } from '@/lib/seo';
import Link from 'next/link';
import CopyText from '@/components/CopyText';

export const metadata = pageMetadata('Press — ADITH Media Kit & Company Facts', 'Press information for ADITH: what ADITH stands for, the three companies, brand colours and how to reach the team.', '/press');
const ABOUT = 'ADITH, which stands for Advancing Digital Innovation Through Humanity, is a group of three companies working together.';
const COLOURS: [string, string][] = [['Teal', '#3DD6C3'], ['Ink', '#0F0F10'], ['Blue', '#6D9BFF'], ['Violet', '#A78BFA']];

// Press board. Coverage, a named press contact and logo files are not published yet, so those parts are left out.
export default function Press() {
  return (
    <div className="w">
      <div style={{ padding: '88px 0 48px' }}>
        <div className="mono kick hd">Press</div>
        <h1 className="hd" style={{ fontSize: 'clamp(44px,6.4vw,80px)', lineHeight: 1.02, marginTop: 20, maxWidth: 860, animationDelay: '.1s' }}>Press and <span style={{ color: 'var(--ac)' }}>media</span></h1>
        <p className="hd mut" style={{ fontSize: 19, lineHeight: 1.6, maxWidth: 580, margin: '24px 0 0', animationDelay: '.2s' }}>Brand colours, our story and how to reach us for journalists and partners.</p>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))', gap: 20, paddingBottom: 96 }}>
        <div className="card rv"><div className="mono kick">About ADITH (boilerplate)</div><p className="mut" style={{ fontSize: 16, lineHeight: 1.7, margin: '16px 0 22px' }}>{ABOUT}</p><div className="cpg"><CopyText text={ABOUT} label="Copy text" /></div></div>
        <div className="card rv"><div className="mono kick">Brand colours</div><div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 10, margin: '16px 0 4px' }}>{COLOURS.map(([n, h]) => <div key={n}><i style={{ display: 'block', height: 56, borderRadius: 10, background: h, border: '1px solid var(--bd)' }} /><div style={{ fontSize: 13, marginTop: 8 }}>{n}</div><div className="mono mut" style={{ fontSize: 10 }}>{h}</div></div>)}</div></div>
        <div className="card rv"><div className="mono kick">Press contact</div><p className="mut" style={{ fontSize: 16, lineHeight: 1.6, margin: '16px 0 22px' }}>Send your question through the contact form and choose the topic Press. The team replies by email.</p><Link className="pb pri" href="/contact">Contact us</Link></div>
      </div>
    </div>
  );
}
