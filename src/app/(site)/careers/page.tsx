import { pageMetadata } from '@/lib/seo';
import { publicClient as createClient } from '@/lib/supabase/server';
import CareersBoard, { type Role } from '@/components/CareersBoard';
import { companies } from '@/lib/site';

export const metadata = pageMetadata('Careers at ADITH — Open Roles Across Three Companies', 'Open roles across Sephry Tech Corp, Sterling Technologies and Rizzbase. Apply online and take a short AI interview.', '/careers');
export const revalidate = 300;
const STEPS = [
  { n: '01', t: 'Apply', p: 'Send your details and CV, then take a short interview with our AI interviewer. It takes about 15 minutes.' },
  { n: '02', t: 'Review', p: 'Reach the pass mark and your application goes to the hiring team of that company, who read it.' },
  { n: '03', t: 'Interview', p: 'Meet the team in one or two conversations.' },
  { n: '04', t: 'Offer', p: 'A decision and a clear next step, with onboarding ready.' },
];

// Careers board: hero, company filter and search, role list with the application panel, and how hiring works.
export default async function Careers({ searchParams }: { searchParams: Promise<{ role?: string }> }) {
  const { role } = await searchParams;
  const supabase = createClient();
  const { data } = await supabase.from('job_openings').select('id, title, department, location, companies(name, accent)').order('created_at', { ascending: false });
  type Row = { id: string; title: string; department: string | null; location: string | null; companies: { name: string; accent: string } | { name: string; accent: string }[] | null };
  const roles: Role[] = ((data ?? []) as Row[]).map((j) => {
    const co = Array.isArray(j.companies) ? j.companies[0] : j.companies;
    return { id: j.id, title: j.title, co: co?.name ?? '', accent: co?.accent ?? 'var(--ac)', meta: [j.department, j.location].filter(Boolean).join(' \u00b7 ') };
  });
  return (
    <div className="w">
      <div style={{ padding: '88px 0 56px' }}>
        <div className="mono hd" style={{ color: 'var(--ac)' }}>Careers</div>
        <h1 className="hd" style={{ fontSize: 'clamp(44px,6.4vw,80px)', lineHeight: 1.02, marginTop: 20, maxWidth: 880, animationDelay: '.1s' }}>Build it with <span style={{ color: 'var(--ac)' }}>three companies</span> behind you</h1>
        <p className="hd" style={{ fontSize: 19, lineHeight: 1.6, color: 'var(--mut)', maxWidth: 600, margin: '24px 0 0', animationDelay: '.2s' }}>Pick a role, apply in about two minutes, and only the hiring team of that company will ever see your application.</p>
      </div>
      <CareersBoard initial={role} roles={roles} companies={companies.map((c) => ({ name: c.name, accent: c.accent }))} />
      <div className="cpg" style={{ paddingBottom: 84 }}>
        <div className="mono" style={{ color: 'var(--ac)' }}>How hiring works</div>
        <h2 style={{ fontSize: 'clamp(32px,4vw,48px)', lineHeight: 1.1, marginTop: 16, maxWidth: 640 }}>Clear steps, no black box.</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(230px,1fr))', gap: 16, marginTop: 40 }}>
          {STEPS.map((s) => (<div key={s.n} className="stp"><div className="mono" style={{ color: 'var(--ac)' }}>{s.n}</div><h3 style={{ fontSize: 22, marginTop: 22 }}>{s.t}</h3><p style={{ color: 'var(--mut)', fontSize: 15, lineHeight: 1.55, margin: '10px 0 0' }}>{s.p}</p></div>))}
        </div>
      </div>
    </div>
  );
}
