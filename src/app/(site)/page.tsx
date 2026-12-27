import Link from 'next/link';
import { pageMetadata } from '@/lib/seo';
import HeroWindow from '@/components/landing/HeroWindow';
import LiveSection from '@/components/landing/LiveSection';
import HeroLivePill from '@/components/landing/HeroLivePill';
import { publicClient as createClient } from '@/lib/supabase/server';
import { companies, nameMeaning } from '@/lib/site';
import { getLiveStatus } from '@/lib/liveStatus';

export const revalidate = 60;
export const metadata = pageMetadata('ADITH — Advancing Digital Innovation Through Humanity', 'ADITH connects Sephry Tech Corp, Sterling Technologies and Rizzbase: services, companies, work, marketplace, careers and ADITH Live. Opening online Sunday 10 January 2027.', '/');
const H2 = { fontSize: 'clamp(30px,4vw,48px)', marginTop: 14 } as const;

export default async function Home() {
  const { data } = await createClient().from('job_openings').select('id, title, department, location, companies(name)').order('created_at', { ascending: false }).limit(4);
  const roles = data ?? [];
  const live = await getLiveStatus();
  const coName = (c: unknown) => ((Array.isArray(c) ? c[0] : c) as { name: string } | null)?.name ?? '';
  return (
    <div className="lp">
      <section className="w hero">
        <HeroLivePill initial={{ live: live.live, videoId: live.videoId, title: live.title }} />
        <div className="eyebrow hd" style={{ animationDelay: '.05s' }}>ADITH &middot; Advancing Digital Innovation Through Humanity</div>
        <h1 className="hd" style={{ animationDelay: '.1s' }}>One workspace for <span style={{ color: 'var(--ac)' }}>every company</span> in the group</h1>
        <p className="hd" style={{ animationDelay: '.2s' }}>Departments, projects, chat, documents and meetings for each company, with the group connected and nothing shared by accident.</p>
        <div className="hd" style={{ display: 'flex', gap: 12, justifyContent: 'center', marginTop: 32, animationDelay: '.3s' }}>
          <Link className="btn pri" href="/companies">Meet the companies</Link>
          <Link className="btn" href="/careers">View careers</Link>
        </div>
        <HeroWindow />
      </section>

      <section className="w sec" id="name">
        <div className="mono mut">Our name</div>
        <h2 style={H2}>ADITH stands for <span style={{ color: 'var(--ac)' }}>Advancing Digital Innovation Through Humanity.</span></h2>
        <div className="nmg">{nameMeaning.map((n) => (<div key={n.k} className="nmc"><div className="nml">{n.k}</div><div className="nmw">{n.w}</div><p>{n.p}</p></div>))}</div>
      </section>

      <section className="w sec" id="platform" style={{ paddingTop: 0 }}>
        <div className="mono mut">Platform</div>
        <h2 style={H2}>Everything a headquarters does, in one place you can actually open.</h2>
        <div className="bento">
          <div className="bt" style={{ gridColumn: 'span 3' }}><div><h3>Chat and channels</h3><p>Group, company, department and project channels, each with its own access.</p></div>
            <div className="ui"><div className="mono mut"># project-atlas</div>
              <div style={{ display: 'flex', gap: 10 }}><span className="av">AB</span><div><b style={{ fontWeight: 500 }}>Amara</b> <span className="mut">10:14</span><br /><span className="mut">Shared the draft with the other company.</span></div></div>
              <div style={{ display: 'flex', gap: 10 }}><span className="av">KT</span><div><b style={{ fontWeight: 500 }}>Kunle</b> <span className="mut">10:16</span><br /><span className="mut">Looks good. Sending for approval.</span></div></div></div></div>
          <div className="bt" style={{ gridColumn: 'span 3' }}><div><h3>Approvals that follow the org chart</h3><p>Sequential steps, clear owners and a record of every decision.</p></div>
            <div className="ui"><div className="line"><span>Purchase request</span><span className="chip">Awaiting group</span></div>
              <div className="line mut"><span><span className="ok">&#10003;</span> Department head</span><span><span className="ok">&#10003;</span> Company director</span><span>&#9679; Group finance</span></div>
              <div style={{ display: 'flex', gap: 8 }}><span className="btn pri" style={{ height: 34, padding: '0 16px' }}>Approve</span><span className="btn" style={{ height: 34, padding: '0 16px' }}>Reject</span></div></div></div>
          <div className="bt" style={{ gridColumn: 'span 2' }}><div><h3>Documents</h3><p>Classifications tied to real access rules.</p></div>
            <div className="ui">{[['Policy handbook', 'Public'], ['Q4 budget', 'Confidential'], ['Board pack', 'Board only']].map(([n, c]) => <div key={n} className="line"><span>{n}</span><span className="chip">{c}</span></div>)}</div></div>
          <div className="bt" style={{ gridColumn: 'span 2' }}><div><h3>Meetings</h3><p>Boardroom, company and shared rooms.</p></div>
            <div className="ui">{[['09:00', 'Leadership weekly'], ['11:30', 'Board meeting'], ['14:00', 'Cross-company sync']].map(([t, n]) => <div key={t} style={{ display: 'flex', gap: 12 }}><span className="mono mut">{t}</span>{n}</div>)}</div></div>
          <div className="bt" style={{ gridColumn: 'span 2' }}><div><h3>Access you can read</h3><p>See exactly who can reach what.</p></div>
            <div className="ui" style={{ gridTemplateColumns: '1.6fr repeat(3,1fr)', alignItems: 'center' }}>
              <span /><span className="mono mut">A</span><span className="mono mut">B</span><span className="mono mut">C</span>
              <span>Employee</span><span className="ok">&#10003;</span><span className="mut">&ndash;</span><span className="mut">&ndash;</span>
              <span>Group admin</span><span className="ok">&#10003;</span><span className="ok">&#10003;</span><span className="ok">&#10003;</span></div></div>
        </div>
      </section>

      <section className="w sec" style={{ paddingTop: 0 }}>
        <div className="mono mut">The group</div>
        <h2 style={H2}>Three companies, each with its own floor.</h2>
        <div className="grid">{companies.map((c) => (
          <Link key={c.slug} href="/companies" className="card ac" style={{ '--c': c.accent } as React.CSSProperties}>
            <strong style={{ fontSize: 20, fontWeight: 500 }}>{c.name}</strong>
            <p className="mut" style={{ margin: '10px 0 0' }}>{c.blurb}</p>
            <div style={{ marginTop: 18, color: 'var(--ac)', fontSize: 14 }}>Visit company page &rarr;</div>
          </Link>))}</div>
      </section>

      <section className="w sec" style={{ paddingTop: 0 }}>
        <div className="mono mut">Security by default</div>
        <h2 style={H2}>Companies stay separate until you say otherwise.</h2>
        <p className="mut" style={{ fontSize: 18, lineHeight: 1.6, maxWidth: 640 }}>Every record belongs to a company. Sharing is explicit and revocable, and every decision lands in an audit log.</p>
      </section>

      <LiveSection />

      <section className="w sec" id="careers" style={{ paddingTop: 0 }}>
        <div className="secrow"><div><div className="mono mut">Careers</div><h2 style={H2}>Build it with us.</h2></div><Link className="btn" href="/careers">Send an open application</Link></div>
        {roles.length === 0 ? <div className="row"><span className="mut">No open roles right now. Send an open application and we will keep it on file.</span><span className="ar">&rarr;</span></div>
          : roles.map((r) => (<Link key={r.id} href="/careers" className="row"><span>{r.title}</span><span className="chip">{coName(r.companies)}</span><span className="mut">{[r.department, r.location].filter(Boolean).join(' · ')}</span><span className="ar">&rarr;</span></Link>))}
      </section>

      <section className="w" style={{ paddingBottom: 40 }}>
        <div className="ctaw"><h2 style={{ fontSize: 'clamp(28px,4vw,44px)' }}>Ready to work as one group?</h2><p className="mut" style={{ margin: '14px 0 28px' }}>Talk to us about bringing your team into the workspace.</p><Link className="btn pri" href="/contact">Contact us</Link></div>
      </section>
    </div>
  );
}
