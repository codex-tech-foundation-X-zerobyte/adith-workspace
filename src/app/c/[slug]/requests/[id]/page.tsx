import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import Thread, { type ThreadMsg } from '@/components/Thread';
import { reply, setRequestStatus } from '../../../../portal/actions';

export default async function StaffRequest({ params, searchParams }: { params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ error?: string }> }) {
  const [{ slug, id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data: r } = await supabase.from('client_requests').select('id, title, body, status, created_at').eq('id', id).maybeSingle();
  if (!r) notFound();
  const { data: replies } = await supabase.from('client_request_replies').select('id, body, from_staff, created_at').eq('request_id', id).order('created_at');
  const items: ThreadMsg[] = [
    { id: 'first', who: 'Client', body: r.body || r.title, at: r.created_at },
    ...(replies ?? []).map((x) => ({ id: x.id, who: x.from_staff ? 'Team' : 'Client', body: x.body, at: x.created_at })),
  ];
  return (
    <>
      <p><Link href={`/c/${slug}/requests`} className="mut">&larr; All requests</Link></p>
      <h1 style={{ fontSize: 32 }}>{r.title}</h1>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '10px 0' }}>
        {(['open', 'in_progress', 'closed'] as const).map((s) => (
          <form key={s} action={setRequestStatus.bind(null, slug, id, s)}><button className={`btn${r.status === s ? ' pri' : ''}`} style={{ height: 34, padding: '0 14px' }} type="submit">{s.replace('_', ' ')}</button></form>))}
      </div>
      <Thread items={items} />
      {sp.error && <p role="alert" style={{ color: 'var(--no)' }}>That did not work. Check your access.</p>}
      {r.status === 'closed' ? <p className="mut">Closed. Reopen it above to reply.</p> : (
        <form action={reply.bind(null, 'c', slug, id)} style={{ maxWidth: 720 }}>
          <label htmlFor="body" className="mut" style={{ fontSize: 13 }}>Reply to the client</label>
          <textarea id="body" name="body" rows={3} required maxLength={4000} />
          <button className="btn pri" type="submit">Send reply</button>
        </form>)}
    </>
  );
}
