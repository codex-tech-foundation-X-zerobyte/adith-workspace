import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import AuthShell from '@/components/AuthShell';
import { createClient } from '@/lib/supabase/server';
import { getClient, CHALLENGE, UUID } from '@/lib/oauth';
import { approve, deny } from './actions';

export const metadata: Metadata = { title: 'Connect an AI app' };
export const dynamic = 'force-dynamic';
const RADIO = { width: 18, height: 18, padding: 0, flex: 'none', marginTop: 3, accentColor: 'var(--ac)' } as const; // the site's default input style would stretch a radio button
type P = { response_type?: string; client_id?: string; redirect_uri?: string; code_challenge?: string; code_challenge_method?: string; state?: string };

// The page a person sees when an AI app asks to connect: who is asking, and how much to allow.
export default async function Authorize({ searchParams }: { searchParams: Promise<P> }) {
  const sp = await searchParams;
  const c = await getClient(sp.client_id ?? '');
  if (!c || sp.response_type !== 'code' || sp.code_challenge_method !== 'S256' || !CHALLENGE.test(sp.code_challenge ?? '') || !sp.redirect_uri || !c.redirects.includes(sp.redirect_uri) || !UUID.test(sp.client_id ?? '')) redirect('/oauth/authorize/error');
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/oauth/authorize?${new URLSearchParams(sp as Record<string, string>).toString()}`)}`);
  const { data: cos } = await supabase.from('companies').select('id, name').order('name');
  const hidden = { client_id: sp.client_id!, redirect_uri: sp.redirect_uri, code_challenge: sp.code_challenge!, state: sp.state ?? '' };
  return (
    <AuthShell>
      <form style={{ display: 'grid', gap: 18 }}>
        <div><div className="mono kick">Connect an AI app</div><h1 style={{ fontSize: 30, marginTop: 10 }}>Allow {c.name} to use ADITH?</h1>
          <p className="mut" style={{ fontSize: 15, margin: '8px 0 0' }}>It will see only what you can see, and every change it makes is recorded as made by AI on your behalf. You can disconnect it any time under AI connection.</p></div>
        {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        <fieldset style={{ border: 0, padding: 0, margin: 0, display: 'grid', gap: 10 }}><legend className="mono mut" style={{ marginBottom: 8 }}>What it may do</legend>
          <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}><input type="radio" name="scope" value="read" defaultChecked style={RADIO} /><span>Look things up only<br /><span className="mut" style={{ fontSize: 13 }}>Projects, tasks, approvals and meetings. Recommended.</span></span></label>
          <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}><input type="radio" name="scope" value="read_write" style={RADIO} /><span>Look things up and update tasks<br /><span className="mut" style={{ fontSize: 13 }}>It can also add tasks and change their status.</span></span></label>
        </fieldset>
        <label className="lb">Which companies<select className="in" name="company" defaultValue=""><option value="">All companies I can see</option>{(cos ?? []).map((x) => <option key={x.id} value={x.id}>{x.name} only</option>)}</select></label>
        <div style={{ display: 'flex', gap: 10 }}><button className="pb pri" style={{ height: 48, flex: 1 }} formAction={approve}>Allow</button><button className="pb" style={{ height: 48 }} formAction={deny}>Cancel</button></div>
        <span className="mut" style={{ fontSize: 12 }}>Signed in as {user.email}. Only continue if you started this connection yourself.</span>
      </form>
    </AuthShell>
  );
}
