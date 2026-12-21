import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { siteOrigin } from '@/lib/origin';
import { MeetGate } from '@/components/LiveMeeting';

export const metadata: Metadata = { title: 'Meeting', robots: { index: false } };

type Pub = { title: string; company: string; scope?: string; guests_allowed: boolean; open: boolean; ended: boolean; starts_at: string; locked?: boolean; waiting_room?: boolean };
const Notice = ({ title, body, action }: { title: string; body: string; action?: React.ReactNode }) => (
  <main className="mtg" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
    <div className="mtg-notice"><span className="mtg-chip"><i />ADITH meeting</span><h1 style={{ fontSize: 28, margin: 0, letterSpacing: '-.02em' }}>{title}</h1><p className="mut" style={{ margin: 0, lineHeight: 1.6 }}>{body}</p>{action}</div>
  </main>);

// The meeting link. Anyone with it can look; what they may do is decided by the database (members) or by the host's setting (guests).
export default async function Meet({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!/^[0-9a-f]{4}(-[0-9a-f]{4}){3}$/i.test(code)) notFound();
  const c = code.toLowerCase(), supabase = await createClient();
  const { data: pubRaw } = await supabase.rpc('meeting_public_info', { p_code: c });
  const pub = pubRaw as Pub | null;
  if (!pub) return <Notice title="This meeting link is not valid" body="Check the link with the person who sent it." />;
  if (pub.ended) return <Notice title="This meeting has ended" body={`${pub.title} is over and the link no longer works.`} />;
  if (!pub.open) return <Notice title="This meeting has not opened yet" body={`${pub.title} opens 30 minutes before it starts, at ${new Date(pub.starts_at).toUTCString().replace(' GMT', ' UTC')}. Come back then with the same link.`} />;
  const { data: { user } } = await supabase.auth.getUser();
  const link = `${await siteOrigin()}/meet/${c}`;
  if (user) {
    const [{ data: info, error }, { data: prof }] = await Promise.all([supabase.rpc('meeting_info', { p_code: c }), supabase.from('profiles').select('full_name, email').eq('id', user.id).maybeSingle()]);
    if (error || !info) return <Notice title="You cannot join this meeting" body={error?.message ?? 'This link is not valid.'} action={<Link className="pb" href="/workspace">Back to the workspace</Link>} />;
    const name = prof?.full_name?.trim() || (prof?.email ?? 'Member').split('@')[0];
    const i = info as { title: string; company: string; scope?: string; is_host: boolean };
    return <MeetGate meeting={{ code: c, title: i.title, company: i.company, scope: i.scope, isHost: i.is_host, me: { id: user.id, name }, guestsAllowed: pub.guests_allowed, link, joined: false, wantMic: true, wantCam: true }} />;
  }
  if (pub.locked) return <Notice title="This meeting is locked" body={`The host of ${pub.title} is not letting anyone else in right now. Ask them to unlock it, then open this link again.`} />;
  if (!pub.guests_allowed) return <Notice title="Sign in to join" body={`${pub.title} is for people with an account. Sign in, then open this link again.`} action={<Link className="pb pri" href={`/login?next=/meet/${c}`}>Sign in</Link>} />;
  return <MeetGate meeting={{ code: c, title: pub.title, company: pub.company, scope: pub.scope, isHost: false, me: null, guestsAllowed: true, link, joined: false, wantMic: true, wantCam: true }} />;
}
