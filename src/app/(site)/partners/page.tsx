import { pageMetadata } from '@/lib/seo';
import PartnerForm from '@/components/PartnerForm';

export const metadata = pageMetadata('Partners — ADITH Technology & Community Partners', 'Technology, client and community partners working with ADITH and Sephry Tech Corp, including Amplitude and MongoDB for Startups.', '/partners');
const TYPES = [{ n: '01', t: 'Technology partners', p: 'Platforms and tools that make our work faster and safer.' }, { n: '02', t: 'Client partners', p: 'Long-term relationships built on shared outcomes.' }, { n: '03', t: 'Community partners', p: 'Schools, programmes and groups that put people first.' }];

// Partners & Sponsors — only approved sponsors listed; add entries as approvals land.
const SPONSORS = [{ name: 'Amplitude', role: 'Product analytics partner', text: 'Amplitude helps product teams understand how people really use an app — signups, activation, drop-offs and retention. ADITH / Sephry Tech Corp was approved for the Amplitude Startup Plan: 12 months of Amplitude Growth, supporting data-driven decisions for Zerøbyte Business and the ADITH developer platform.', href: 'https://amplitude.com' }, { name: 'MongoDB', role: 'Database partner', text: 'MongoDB is the developer data platform behind MongoDB Atlas, the cloud database service. ADITH / Sephry Tech Corp was approved for MongoDB for Startups: $500 in Atlas credits, 200M Voyage AI tokens and Developer Support.', href: 'https://www.mongodb.com' }];
export default function Partners() {
  return (
    <>
      <div className="w"><div style={{ padding: '88px 0 56px' }}>
        <div className="mono kick hd">Partners</div>
        <h1 className="hd" style={{ fontSize: 'clamp(44px,6.4vw,80px)', lineHeight: 1.02, marginTop: 20, animationDelay: '.1s' }}>Better <span style={{ color: 'var(--ac)' }}>together</span></h1>
        <p className="hd mut" style={{ fontSize: 19, lineHeight: 1.6, maxWidth: 620, margin: '24px 0 0', animationDelay: '.2s' }}>We work with technology providers, clients and communities who share our belief that technology should serve people.</p>
      </div></div>
      <div className="sec0"><div className="w">
        <div className="rv"><div className="mono kick">Partners &amp; Sponsors</div><h2 style={{ fontSize: 'clamp(32px,4.2vw,50px)', lineHeight: 1.1, marginTop: 14 }}>Supported by teams who believe in builders.</h2><p className="mut" style={{ fontSize: 17, lineHeight: 1.6, maxWidth: 640, margin: '18px 0 0' }}>We are grateful to the companies supporting ADITH and our brands as we build technology that solves real problems in Nigeria.</p></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))', gap: 16, marginTop: 40 }}>{SPONSORS.map((s) => <div key={s.name} className="card rv"><p style={{ fontSize: 32, fontWeight: 700, margin: 0, letterSpacing: '-0.01em' }}>{s.name}</p><p className="mono kick" style={{ marginTop: 10 }}>{s.role}</p><p className="mut" style={{ fontSize: 15, lineHeight: 1.6, margin: '14px 0 0' }}>{s.text}</p><a href={s.href} target="_blank" rel="noreferrer" style={{ display: 'inline-block', marginTop: 18, color: 'var(--ac)', fontWeight: 600, textDecoration: 'none' }}>Visit {s.href.replace('https://','').replace('www.','')} →</a></div>)}</div>
      </div></div>
      <div className="sec0 band"><div className="w">
        <div className="rv"><div className="mono kick">Ways to partner</div><h2 style={{ fontSize: 'clamp(32px,4.2vw,50px)', lineHeight: 1.1, marginTop: 14 }}>Three ways to work with us.</h2></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(250px,1fr))', gap: 16, marginTop: 44 }}>{TYPES.map((x) => <div key={x.n} className="card rv" style={{ background: 'var(--bg)' }}><span className="mono kick">{x.n}</span><h3 style={{ fontSize: 22, marginTop: 22 }}>{x.t}</h3><p className="mut" style={{ fontSize: 15, lineHeight: 1.55, margin: '10px 0 0' }}>{x.p}</p></div>)}</div>
      </div></div>
      <div className="sec0"><div className="w" style={{ display: 'flex', flexWrap: 'wrap', gap: 56, alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 340px' }}><div className="mono kick">Partner with ADITH</div><h2 style={{ fontSize: 'clamp(32px,4.2vw,50px)', lineHeight: 1.1, marginTop: 14 }}>Tell us about your organisation.</h2></div>
        <div className="card cpg" style={{ flex: '1 1 460px', maxWidth: 620 }}><PartnerForm /></div>
      </div></div>
    </>
  );
}
