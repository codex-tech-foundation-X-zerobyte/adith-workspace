import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { when } from '@/lib/names';

// Presentations this client was invited to (row security shows only those).
export default async function PortalPresentations({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const supabase = await createClient();
  const { data: company } = await supabase.from('companies').select('id, name').eq('slug', slug).maybeSingle();
  if (!company) notFound();
  const { data: sessions } = await supabase.from('presentation_sessions')
    .select('id, title, status, started_at, ended_at, presenter_id')
    .eq('company_id', company.id).order('started_at', { ascending: false }).limit(30);
  const ids = Array.from(new Set((sessions ?? []).map((s) => s.presenter_id as string)));
  const { data: ps } = ids.length
    ? await supabase.from('profiles').select('id, full_name, email').in('id', ids)
    : { data: [] as { id: string; full_name: string | null; email: string | null }[] };
  const who = new Map((ps ?? []).map((p) => [p.id as string, (p.full_name || p.email || 'Your team') as string]));
  const live = (sessions ?? []).filter((s) => s.status === 'live');
  const past = (sessions ?? []).filter((s) => s.status !== 'live');
  return (
    <>
      <h1 style={{ fontSize: 36 }}>Presentations</h1>
      <p className="mut">Live sessions {company.name} has invited you to. Join and watch the stage; you can ask questions in the room.</p>
      <h2 style={{ fontSize: 22, marginTop: 36 }}>Live now</h2>
      {live.length === 0 ? <p className="mut">Nothing is live right now. When you are invited, it will appear here and in your notifications.</p> : (
        <div className="grid">{live.map((s) => (
          <div key={s.id} className="card">
            <span className="tag" style={{ color: 'var(--no)' }}>Live</span>
            <strong style={{ fontWeight: 500, display: 'block', marginTop: 10 }}>{s.title}</strong>
            <p className="mut" style={{ fontSize: 14 }}>{who.get(s.presenter_id as string)} · started {when(s.started_at)}</p>
            <Link className="btn pri" href={`/portal/${slug}/presentations/${s.id}`}>Join presentation</Link>
          </div>))}</div>)}
      {past.length > 0 && (<>
        <h2 style={{ fontSize: 22, marginTop: 40 }}>Earlier</h2>
        <table><tbody>{past.map((s) => (
          <tr key={s.id}><td>{s.title}</td><td className="mut">{who.get(s.presenter_id as string)}</td><td className="mut">ended {s.ended_at ? when(s.ended_at) : ''}</td></tr>))}</tbody></table>
      </>)}
    </>
  );
}
