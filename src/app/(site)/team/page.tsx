import { pageMetadata } from '@/lib/seo';
import Link from 'next/link';
import { publicClient as createClient } from '@/lib/supabase/server';

export const metadata = pageMetadata('ADITH Team — People Across Three Companies', 'Meet the people building Sephry Tech Corp, Sterling Technologies and Rizzbase under ADITH.', '/team');
export const revalidate = 300;
type Co = { name: string; accent: string };
const one = <T,>(v: T | T[] | null) => (Array.isArray(v) ? v[0] : v);
const ini = (n: string) => n.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('');

// Team board. People, roles, pictures and bios are managed in the HQ workspace under Website, Team.
export default async function Team() {
  const { data } = await createClient().from('team_members').select('id, name, role_title, bio, photo_path, companies(name, accent)').eq('published', true).order('sort').order('name');
  const people = data ?? [];
  return (
    <div className="w">
      <div style={{ padding: '88px 0 48px' }}>
        <div className="mono kick hd">Team</div>
        <h1 className="hd" style={{ fontSize: 'clamp(44px,6.4vw,80px)', lineHeight: 1.02, marginTop: 20, maxWidth: 860, animationDelay: '.1s' }}>The people of <span style={{ color: 'var(--ac)' }}>ADITH</span></h1>
        <p className="hd mut" style={{ fontSize: 19, lineHeight: 1.6, maxWidth: 580, margin: '24px 0 0', animationDelay: '.2s' }}>Meet the leaders and teams across the group and its three companies.</p>
      </div>
      {people.length === 0 ? <div className="card rv" style={{ textAlign: 'center', padding: '56px 24px' }}><h3 style={{ fontSize: 22 }}>Team profiles are coming soon</h3><p className="mut" style={{ margin: '10px 0 0' }}>We will introduce the people behind the group here.</p></div> : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(260px,1fr))', gap: 16 }}>
          {people.map((p) => { const c = one(p.companies as Co | Co[] | null); return (
            <div key={p.id} className="card rv">
              {p.photo_path ? <img src={p.photo_path} alt={p.name} style={{ width: 88, height: 88, borderRadius: '50%', objectFit: 'cover', display: 'block' }} /> : <div aria-hidden="true" style={{ width: 88, height: 88, borderRadius: '50%', background: 'var(--bd)', display: 'grid', placeItems: 'center', fontSize: 26 }}>{ini(p.name)}</div>}
              <h3 style={{ fontSize: 21, marginTop: 20 }}>{p.name}</h3>
              {p.role_title && <p className="mut" style={{ fontSize: 14, margin: '6px 0 0' }}>{p.role_title}</p>}
              <span className="chip" style={{ color: c?.accent ?? 'var(--ac)', marginTop: 14 }}>{c?.name ?? 'Group'}</span>
              {p.bio && <p className="mut" style={{ fontSize: 14, lineHeight: 1.6, margin: '14px 0 0' }}>{p.bio}</p>}
            </div>); })}
        </div>)}
      <div className="card rv" style={{ textAlign: 'center', padding: '56px 24px', margin: '40px 0 96px', background: 'var(--bg2)' }}>
        <h2 style={{ fontSize: 'clamp(28px,3.6vw,40px)' }}>Want to join the team?</h2>
        <p className="mut" style={{ fontSize: 17, margin: '12px 0 26px' }}>See the open roles across all three companies.</p>
        <Link className="btn pri" style={{ height: 46, padding: '0 26px' }} href="/careers">View careers</Link>
      </div>
    </div>
  );
}
