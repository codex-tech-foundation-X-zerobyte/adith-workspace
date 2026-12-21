import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { publicClient as createClient } from '@/lib/supabase/server';
import { companies } from '@/lib/site';

export const revalidate = 300;
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params, c = companies.find((x) => x.slug === slug);
  return c ? { title: c.name } : {};
}

// Company board: name and description, talk to the team, open roles at this company, closing call to action.
// Services, selected work and metrics are not published yet, so those sections are left out.
export default async function Company({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params, c = companies.find((x) => x.slug === slug);
  if (!c) notFound();
  const supabase = createClient();
  const { data: row } = await supabase.from('companies').select('id, public_description, public_image').eq('slug', slug).maybeSingle();
  const { data: sv } = row ? await supabase.from('site_services').select('id, name, summary').eq('published', true).contains('company_ids', [row.id]).order('sort') : { data: [] };
  const { data: work } = row ? await supabase.from('case_studies').select('slug, title, client').eq('published', true).eq('company_id', row.id).order('created_at', { ascending: false }).limit(6) : { data: [] };
  const { data: roles } = row ? await supabase.from('job_openings').select('id, title, department, location').eq('company_id', row.id).order('created_at', { ascending: false }) : { data: [] };
  return (
    <>
      <div className="w"><div style={{ display: 'flex', flexWrap: 'wrap', gap: 56, padding: '88px 0 80px', alignItems: 'center' }}>
        <div style={{ flex: '1 1 420px' }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }} className="hd"><i className="dot" style={{ background: c.accent }} /><span className="mono mut">Company</span></div>
          <h1 className="hd" style={{ fontSize: 'clamp(44px,6vw,76px)', lineHeight: 1.03, marginTop: 18, animationDelay: '.1s' }}>{c.name}</h1>
          <p className="hd mut" style={{ fontSize: 19, lineHeight: 1.6, maxWidth: 520, margin: '22px 0 30px', animationDelay: '.2s' }}>{row?.public_description || c.blurb}</p>
          <div className="hd" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', animationDelay: '.3s' }}><Link className="btn pri" href="/contact">Talk to this team</Link><Link className="btn" href="/careers">View open roles</Link></div>
        </div>
        <div className="art hd" aria-hidden="true" style={{ flex: '1 1 380px', minHeight: 300, animationDelay: '.25s', ...(row?.public_image ? { padding: 0, overflow: 'hidden' } : {}) }}>{row?.public_image ? <img src={row.public_image} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain', background: '#fff', padding: 12, boxSizing: 'border-box', minHeight: 300 }} /> : <><i style={{ display: 'block', height: 10, width: '80%', borderRadius: 6, background: c.accent }} /><i style={{ display: 'block', height: 10, width: '55%', borderRadius: 6, background: 'var(--bd2)' }} /><i style={{ display: 'block', height: 10, width: '68%', borderRadius: 6, background: 'var(--bd2)' }} /></>}</div>
      </div></div>
      {((sv ?? []).length > 0 || (work ?? []).length > 0) && <div className="w" style={{ paddingBottom: 72 }}>
        {(sv ?? []).length > 0 && <><div className="mono kick">What this company does</div><div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))', gap: 16, margin: '20px 0 40px' }}>{(sv ?? []).map((x) => <div key={x.id} className="card rv"><h3 style={{ fontSize: 20 }}>{x.name}</h3>{x.summary && <p className="mut" style={{ fontSize: 14, lineHeight: 1.55, margin: '10px 0 0' }}>{x.summary}</p>}</div>)}</div></>}
        {(work ?? []).length > 0 && <><div className="mono kick">Selected work</div><div style={{ margin: '20px 0 0' }}>{(work ?? []).map((w) => <Link key={w.slug} href={`/work/${w.slug}`} className="srow"><span style={{ flex: 1, fontSize: 20 }}>{w.title}</span><span className="mut" style={{ fontSize: 14 }}>{w.client}</span><span style={{ color: 'var(--ac)' }}>&rarr;</span></Link>)}</div></>}
      </div>}
      <div className="sec0 band"><div className="w">
        <div className="rv"><div className="mono kick">Careers</div><h2 style={{ fontSize: 'clamp(32px,4.2vw,50px)', lineHeight: 1.1, marginTop: 14 }}>Open roles at this company.</h2></div>
        <div style={{ marginTop: 36 }}>
          {(roles ?? []).map((r) => <Link key={r.id} href={`/careers/${r.id}`} className="srow"><span style={{ flex: 1, fontSize: 20 }}>{r.title}</span><span className="mut" style={{ fontSize: 14 }}>{[r.department, r.location].filter(Boolean).join(' \u00b7 ')}</span><span style={{ color: 'var(--ac)' }}>&rarr;</span></Link>)}
          {(roles ?? []).length === 0 && <p className="mut">No open roles right now.</p>}
        </div>
      </div></div>
      <div className="sec0"><div className="w"><div className="rv card" style={{ padding: '60px 32px', textAlign: 'center', background: 'var(--bg2)' }}>
        <h2 style={{ fontSize: 'clamp(30px,4vw,46px)', lineHeight: 1.1 }}>Want to work with this company?</h2>
        <p className="mut" style={{ fontSize: 18, margin: '14px auto 28px', maxWidth: 480 }}>Send us a message and the right team will reply.</p>
        <Link className="btn pri" style={{ height: 46, padding: '0 28px' }} href="/contact">Contact us</Link>
      </div></div></div>
    </>
  );
}
