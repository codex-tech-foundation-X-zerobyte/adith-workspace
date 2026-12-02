import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import Thread, { type ThreadMsg } from '@/components/Thread';
import { reply } from '../../../actions';

export default async function PortalRequest({ params, searchParams }: { params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ error?: string }> }) {
  const [{ slug, id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data: r } = await supabase.from('client_requests').select('id, title, body, status, created_at').eq('id', id).maybeSingle();
  if (!r) notFound();
  const { data: replies } = await supabase.from('client_request_replies').select('id, body, from_staff, created_at').eq('request_id', id).order('created_at');
  const items: ThreadMsg[] = [
    { id: 'first', who: 'You', body: r.body || r.title, at: r.created_at },
    ...(replies ?? []).map((x) => ({ id: x.id, who: x.from_staff ? 'The team' : 'You', body: x.body, at: x.created_at })),
  ];
  return (
    <>
      <p><Link href={`/portal/${slug}/requests`} className="mut">&larr; All requests</Link></p>
      <h1 style={{ fontSize: 32 }}>{r.title}</h1>
      <p><span className="tag">{r.status.replace('_', ' ')}</span></p>
      <Thread items={items} />
      {sp.error && <p role="alert" style={{ color: 'var(--no)' }}>That did not work. Try again.</p>}
      {r.status === 'closed' ? <p className="mut">This request is closed. Send a new request if you need anything else.</p> : (
        <form action={reply.bind(null, 'portal', slug, id)} style={{ maxWidth: 720 }}>
          <label htmlFor="body" className="mut" style={{ fontSize: 13 }}>Your reply</label>
          <textarea id="body" name="body" rows={3} required maxLength={4000} />
          <button className="btn pri" type="submit">Send reply</button>
        </form>)}
    </>
  );
}
