import { pageMetadata } from '@/lib/seo';
import Link from 'next/link';
import { publicClient as createClient } from '@/lib/supabase/server';

export const metadata = pageMetadata('Our Work — ADITH Case Studies', 'Case studies and shipped work from Sephry Tech Corp, Sterling Technologies and Rizzbase under ADITH.', '/work');
export const revalidate = 300;
type Co = { name: string; accent: string };
const one = <T,>(v: T | T[] | null) => (Array.isArray(v) ? v[0] : v);

// Work board. Case studies are managed in the HQ workspace under Website, Work.
export default async function Work() {
  const { data } = await createClient().from('case_studies').select('slug, title, client, year, summary, image_path, companies(name, accent)').eq('published', true).order('created_at', { ascending: false });
  const items = data ?? [];
  const { data: introData } = await createClient().from('project_introductions')
    .select('id, project_name, company_name, summary, progress_percent, lead_name')
    .eq('landing_status', 'published').order('updated_at', { ascending: false });
  const intros = introData ?? [];
  return (
    <div className="w">
      <div style={{ padding: '88px 0 48px' }}>
        <div className="mono kick hd">Our work</div>
        <h1 className="hd" style={{ fontSize: 'clamp(44px,6.4vw,80px)', lineHeight: 1.02, marginTop: 20, maxWidth: 860, animationDelay: '.1s' }}>Projects that <span style={{ color: 'var(--ac)' }}>moved people</span> forward</h1>
        <p className="hd mut" style={{ fontSize: 19, lineHeight: 1.6, maxWidth: 580, margin: '24px 0 0', animationDelay: '.2s' }}>Case studies from across the group and its three companies.</p>
      </div>
      {intros.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))', gap: 20, paddingBottom: 40 }}>
          {intros.map((w) => (
            <article key={w.id} className="post rv"><div style={{ padding: '24px', display: 'grid', gap: 12 }}>
              <span className="chip" style={{ justifySelf: 'start' }}>{w.company_name}</span>
              <h3 style={{ fontSize: 22, lineHeight: 1.2 }}>{w.project_name}</h3>
              {w.summary && <p className="mut" style={{ fontSize: 14, lineHeight: 1.55, margin: 0 }}>{w.summary}</p>}
              <span className="mono mut" style={{ fontSize: 11 }}>{w.progress_percent}% complete{w.lead_name ? ` · Lead: ${w.lead_name}` : ''}</span>
            </div></article>))}
        </div>)}
      {items.length === 0 && intros.length === 0 ? (
        <div className="card rv" style={{ textAlign: 'center', padding: '64px 24px', marginBottom: 96 }}>
          <h3 style={{ fontSize: 24 }}>Case studies are coming soon</h3>
          <p className="mut" style={{ margin: '12px auto 26px', maxWidth: 460, lineHeight: 1.6 }}>We are preparing our first projects for publication. Have a project in mind?</p>
          <Link className="pb pri" style={{ height: 46, padding: '0 26px' }} href="/contact">Start a project</Link>
        </div>) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))', gap: 20, paddingBottom: 96 }}>
          {items.map((w) => { const c = one(w.companies as Co | Co[] | null); return (
            <Link key={w.slug} href={`/work/${w.slug}`} className="post rv">
              {w.image_path ? <img src={w.image_path} alt="" style={{ width: '100%', height: 190, objectFit: 'cover', display: 'block' }} /> : <div className="ph" aria-hidden="true" />}
              <div style={{ padding: '6px 24px 26px', display: 'grid', gap: 12 }}>
                <span className="chip" style={{ color: c?.accent ?? 'var(--ac)', justifySelf: 'start' }}>{c?.name ?? 'Group'}</span>
                <h3 style={{ fontSize: 22, lineHeight: 1.2 }}>{w.title}</h3>
                {w.summary && <p className="mut" style={{ fontSize: 14, lineHeight: 1.55, margin: 0 }}>{w.summary}</p>}
                <span className="mono mut" style={{ fontSize: 11 }}>{[w.client, w.year].filter(Boolean).join(' \u00b7 ')}</span>
              </div>
            </Link>); })}
        </div>)}
    </div>
  );
}
