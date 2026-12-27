import { pageMetadata } from '@/lib/seo';
import Link from 'next/link';
import { publicClient as createClient } from '@/lib/supabase/server';

export const metadata = pageMetadata('ADITH Services — Software, Platforms & Digital Products', 'Services from the ADITH companies: discover, design, build, launch and support for software, platforms and digital products.', '/services');
export const revalidate = 300;
const STEPS = [
  { n: '01', t: 'Discover', p: 'We listen and define the real problem.' }, { n: '02', t: 'Design', p: 'Clear concepts, tested early with your team.' },
  { n: '03', t: 'Build', p: 'Secure, modern engineering in short cycles.' }, { n: '04', t: 'Launch', p: 'A smooth release with training and handover.' }, { n: '05', t: 'Support', p: 'Ongoing care so it keeps working.' },
];

// Services board. The services and who delivers each are managed in the HQ workspace under Website, Services.
export default async function Services() {
  const supabase = createClient();
  const [{ data: sv }, { data: cos }] = await Promise.all([supabase.from('site_services').select('id, name, summary, company_ids').eq('published', true).order('sort').order('name'), supabase.from('companies').select('id, name, accent').order('name')]);
  const services = sv ?? [], companies = cos ?? [];
  return (
    <>
      <div className="w"><div style={{ padding: '88px 0 56px' }}>
        <div className="mono kick hd">Services</div>
        <h1 className="hd" style={{ fontSize: 'clamp(44px,6.4vw,80px)', lineHeight: 1.02, marginTop: 20, maxWidth: 900, animationDelay: '.1s' }}>What we do, <span style={{ color: 'var(--ac)' }}>end to end</span></h1>
        <p className="hd mut" style={{ fontSize: 19, lineHeight: 1.6, maxWidth: 620, margin: '24px 0 0', animationDelay: '.2s' }}>From first idea to long-term support, the group covers the full journey with three specialist companies.</p>
      </div></div>
      {services.length > 0 && <div className="w" style={{ paddingBottom: 72 }}>{services.map((x) => (
        <div key={x.id} className="rv" style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'center', padding: '30px 0', borderTop: '1px solid var(--bd)' }}>
          <div style={{ flex: '1 1 320px' }}><h3 style={{ fontSize: 28 }}>{x.name}</h3>{x.summary && <p className="mut" style={{ fontSize: 16, lineHeight: 1.6, margin: '10px 0 0', maxWidth: 560 }}>{x.summary}</p>}</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{companies.filter((c) => (x.company_ids ?? []).includes(c.id)).map((c) => <span key={c.id} className="chip" style={{ color: c.accent }}>{c.name}</span>)}</div>
        </div>))}</div>}
      <div className="sec0 band"><div className="w">
        <div className="rv"><div className="mono kick">How we work</div><h2 style={{ fontSize: 'clamp(32px,4.2vw,50px)', lineHeight: 1.1, marginTop: 14 }}>A clear process, every time.</h2></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 16, marginTop: 44 }}>
          {STEPS.map((s) => <div key={s.n} className="card rv" style={{ background: 'var(--bg)' }}><span className="mono kick">{s.n}</span><h3 style={{ fontSize: 22, marginTop: 22 }}>{s.t}</h3><p className="mut" style={{ fontSize: 14, lineHeight: 1.55, margin: '10px 0 0' }}>{s.p}</p></div>)}
        </div>
      </div></div>
      <div className="sec0"><div className="w"><div className="rv card" style={{ padding: '60px 32px', textAlign: 'center', background: 'var(--bg2)' }}>
        <h2 style={{ fontSize: 'clamp(30px,4vw,46px)', lineHeight: 1.1 }}>Let us scope your project</h2>
        <p className="mut" style={{ fontSize: 18, margin: '14px auto 28px', maxWidth: 480 }}>Tell us what you need and we will match you with the right company.</p>
        <Link className="btn pri" style={{ height: 46, padding: '0 28px' }} href="/contact">Start a project</Link>
      </div></div></div>
    </>
  );
}
