import { pageMetadata } from '@/lib/seo';
import Link from 'next/link';
import { companies } from '@/lib/site';
import { publicClient as createClient } from '@/lib/supabase/server';

export const metadata = pageMetadata('ADITH Companies — Sephry Tech, Sterling Technologies & Rizzbase', 'Meet the three companies under ADITH: Sephry Tech Corp, Sterling Technologies and Rizzbase, each with its own floor and shared group services.', '/companies');
const SHARED = ['Human resources', 'Finance', 'Legal', 'IT and security', 'Communications'];
const VARS = ['--ca', '--cb', '--cc'];
const bar = (w: number, c: string) => ({ height: 10, borderRadius: 6, width: `${w}%`, background: c });

// Companies board: hero, one row per company, shared services band, closing call to action.
export const revalidate = 300;
export default async function Companies() {
  const { data: rows } = await createClient().from('companies').select('slug, public_description, public_image');
  const db = new Map((rows ?? []).map((r) => [r.slug, r]));
  return (
    <>
      <div className="w">
        <div style={{ padding: '88px 0 56px' }}>
          <div className="mono kick hd">Companies</div>
          <h1 className="hd" style={{ fontSize: 'clamp(44px,6.4vw,80px)', lineHeight: 1.02, marginTop: 20, maxWidth: 900, animationDelay: '.1s' }}>Three companies, <span style={{ color: 'var(--ac)' }}>one</span> group</h1>
          <p className="hd mut" style={{ fontSize: 19, lineHeight: 1.6, maxWidth: 600, margin: '24px 0 0', animationDelay: '.2s' }}>Each company runs independently with its own people, projects and clients. ADITH connects them where it helps and nowhere else.</p>
        </div>
        <div style={{ marginBottom: 40 }}>
          {companies.map((c, i) => (
            <div key={c.slug} className="cr rv">
              <div>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}><i className="dot" style={{ background: `var(${VARS[i]})` }} /><span className="mono mut">Company {'ABC'[i]}</span></div>
                <h2 style={{ fontSize: 40, lineHeight: 1.05, marginTop: 16 }}>{c.name}</h2>
                <p className="mut" style={{ fontSize: 17, lineHeight: 1.6, margin: '14px 0 0', maxWidth: 460 }}>{db.get(c.slug)?.public_description || c.blurb}</p>
                <Link className="go" href={`/companies/${c.slug}`}>Visit company page <span>&rarr;</span></Link>
              </div>
              <div className="art" aria-hidden="true" style={db.get(c.slug)?.public_image ? { padding: 0, overflow: 'hidden' } : undefined}>{db.get(c.slug)?.public_image ? <img src={db.get(c.slug)!.public_image!} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain', background: '#fff', padding: 12, boxSizing: 'border-box', minHeight: 200 }} /> : <>
                <div style={bar(80, `var(${VARS[i]})`)} /><div style={bar(55, 'var(--bd2)')} /><div style={bar(68, 'var(--bd2)')} />
                <span className="mono mut" style={{ fontSize: 11 }}>Company image or product screen</span></>}
              </div>
            </div>))}
        </div>
      </div>
      <div className="sec0 band"><div className="w">
        <div className="rv"><div className="mono kick">Shared across the group</div><h2 style={{ fontSize: 'clamp(32px,4.2vw,50px)', lineHeight: 1.1, marginTop: 14, maxWidth: 760 }}>Shared services, only where they make sense.</h2></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 16, marginTop: 44 }}>
          {SHARED.map((s) => (
            <div key={s} className="card rv" style={{ background: 'var(--bg)' }}><h3 style={{ fontSize: 20 }}>{s}</h3><p className="mut" style={{ fontSize: 14, margin: '10px 0 14px' }}>Shared by agreement between companies.</p><span className="chip mut">To be confirmed</span></div>))}
        </div>
      </div></div>
      <div className="sec0"><div className="w"><div className="rv card" style={{ padding: '60px 32px', textAlign: 'center', background: 'var(--bg2)' }}>
        <h2 style={{ fontSize: 'clamp(30px,4vw,46px)', lineHeight: 1.1 }}>Not sure which company to talk to?</h2>
        <p className="mut" style={{ fontSize: 18, margin: '14px auto 28px', maxWidth: 480 }}>Tell us what you need and we will route you to the right team.</p>
        <Link className="btn pri" style={{ height: 46, padding: '0 28px' }} href="/contact">Contact us</Link>
      </div></div></div>
    </>
  );
}
