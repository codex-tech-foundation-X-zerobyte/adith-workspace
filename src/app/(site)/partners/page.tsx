import type { Metadata } from 'next';
import PartnerForm from '@/components/PartnerForm';

export const metadata: Metadata = { title: 'Partners' };
const TYPES = [{ n: '01', t: 'Technology partners', p: 'Platforms and tools that make our work faster and safer.' }, { n: '02', t: 'Client partners', p: 'Long-term relationships built on shared outcomes.' }, { n: '03', t: 'Community partners', p: 'Schools, programmes and groups that put people first.' }];

// Partners board. Partner logos are not published yet, so that strip is left out.
export default function Partners() {
  return (
    <>
      <div className="w"><div style={{ padding: '88px 0 56px' }}>
        <div className="mono kick hd">Partners</div>
        <h1 className="hd" style={{ fontSize: 'clamp(44px,6.4vw,80px)', lineHeight: 1.02, marginTop: 20, animationDelay: '.1s' }}>Better <span style={{ color: 'var(--ac)' }}>together</span></h1>
        <p className="hd mut" style={{ fontSize: 19, lineHeight: 1.6, maxWidth: 620, margin: '24px 0 0', animationDelay: '.2s' }}>We work with technology providers, clients and communities who share our belief that technology should serve people.</p>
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
