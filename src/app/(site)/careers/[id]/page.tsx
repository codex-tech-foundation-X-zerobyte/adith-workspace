import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import Markdown from '@/components/Markdown';

export const dynamic = 'force-dynamic';
type Co = { name: string; accent: string };
const one = <T,>(v: T | T[] | null) => (Array.isArray(v) ? v[0] : v);
const get = async (id: string) => /^[0-9a-f-]{36}$/i.test(id) ? (await (await createClient()).from('job_openings').select('id, title, department, location, description, created_at, companies(name, accent)').eq('id', id).maybeSingle()).data : null;
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> { const j = await get((await params).id); return j ? { title: j.title } : {}; }

// Job board: back link, company, title, the role text, and a sticky Apply card. More roles sit underneath.
// Pay, benefits, reporting line and closing date are not stored, so those parts of the design are left out.
export default async function Job({ params }: { params: Promise<{ id: string }> }) {
  const j = await get((await params).id);
  if (!j) notFound();
  const co = one(j.companies as Co | Co[] | null);
  const { data: more } = await (await createClient()).from('job_openings').select('id, title, department, location').neq('id', j.id).order('created_at', { ascending: false }).limit(3);
  return (
    <div className="w">
      <div style={{ padding: '56px 0 0' }}><Link href="/careers" className="mut hd" style={{ fontSize: 14 }}>&larr; All roles</Link></div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 56, padding: '32px 0 90px', alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 600px', minWidth: 0 }}>
          <div className="hd" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}><span className="chip" style={{ color: co?.accent ?? 'var(--ac)' }}>{co?.name ?? 'ADITH'}</span>{j.department && <span className="chip mut">{j.department}</span>}{j.location && <span className="chip mut">{j.location}</span>}</div>
          <h1 className="hd" style={{ fontSize: 'clamp(38px,5vw,62px)', lineHeight: 1.05, marginTop: 20, animationDelay: '.1s' }}>{j.title}</h1>
          <div className="mut hd" style={{ fontSize: 14, margin: '16px 0 36px' }}>{j.location ? `${j.location} \u00b7 ` : ''}Posted {new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(j.created_at))}</div>
          <div className="art" style={{ fontSize: 17, lineHeight: 1.75 }}>{j.description ? <Markdown source={j.description} /> : <p>Details for this role will be shared with applicants.</p>}</div>
        </div>
        <div className="card" style={{ flex: '0 1 340px', position: 'sticky', top: 24 }}>
          <div className="mono kick">Apply</div>
          <h3 style={{ fontSize: 22, margin: '14px 0 8px' }}>Interested in this role?</h3>
          <p className="mut" style={{ fontSize: 14, lineHeight: 1.55, margin: '0 0 22px' }}>It takes about 15 minutes: your details, your CV, then a short AI interview. Only the hiring team of this company sees your application.</p>
          <Link className="pb pri" style={{ height: 48, width: '100%' }} href={`/careers?role=${j.id}`}>Apply now</Link>
          {j.department && <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 22, paddingTop: 20, borderTop: '1px solid var(--bd)', fontSize: 14 }}><span className="mut">Department</span><span>{j.department}</span></div>}
        </div>
      </div>
      {(more ?? []).length > 0 && <div style={{ paddingBottom: 96 }}><div className="mono kick">More roles</div><div style={{ marginTop: 20, maxWidth: 860 }}>{(more ?? []).map((r) => <Link key={r.id} href={`/careers/${r.id}`} className="srow"><span style={{ flex: 1, fontSize: 20 }}>{r.title}</span><span className="mut" style={{ fontSize: 14 }}>{[r.department, r.location].filter(Boolean).join(' \u00b7 ')}</span><span style={{ color: 'var(--ac)' }}>&rarr;</span></Link>)}</div></div>}
    </div>
  );
}
