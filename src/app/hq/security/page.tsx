import { createClient } from '@/lib/supabase/server';
import { PageHead, StatRow } from '@/components/ws/Bits';
import { when } from '@/lib/names';

const RISKY = /rejected|deleted|revoked|suspended|removed|role/;
const CHECKLIST = [
  ['Require MFA for admins', 'Authentication, Multi-factor in your Supabase dashboard.'],
  ['Turn on leaked password protection', 'Authentication, Sign In / Up, Password security.'],
  ['Keep email confirmation on', 'Authentication, Sign In / Up, Email.'],
  ['List only your real addresses under Redirect URLs', 'Authentication, URL Configuration.'],
  ['Use your own email sender (SMTP)', 'Authentication, SMTP Settings.'],
];

// Security (design view 22): what the app itself can see. Sign-in policies and live sessions belong to Supabase Auth and are not readable here,
// so they appear as a checklist to review in the Supabase dashboard, not as a score.
export default async function Security() {
  const supabase = await createClient(), now = Date.now();
  const [{ data: admins }, { data: allTokens }, { data: log }, { data: profs }] = await Promise.all([
    supabase.from('memberships').select('user_id').in('role', ['group_owner', 'group_admin']),
    supabase.from('api_tokens').select('id, user_id, name, scope, expires_at, last_used_at').is('revoked_at', null).limit(100),
    supabase.from('audit_log').select('id, actor_id, action, target_type, created_at').order('created_at', { ascending: false }).limit(200),
    supabase.from('profiles').select('id, full_name, email'),
  ]);
  const tokens = (allTokens ?? []).filter((t) => new Date(t.expires_at).getTime() > now); // expired ones are not active
  const who = new Map((profs ?? []).map((p) => [p.id as string, (p.full_name || p.email || 'System') as string]));
  const risky = (log ?? []).filter((e) => RISKY.test(e.action));
  const soon = tokens.filter((t) => new Date(t.expires_at).getTime() - now < 14 * 86400000).length;
  return (
    <>
      <PageHead title="Security" sub="Access, tokens and alerts for the whole group." />
      <StatRow stats={[{ label: 'Group administrators', value: new Set((admins ?? []).map((a) => a.user_id)).size }, { label: 'Active access tokens', value: tokens.length }, { label: 'Tokens expiring in 14 days', value: soon, color: soon ? 'var(--no)' : undefined }, { label: 'Sensitive events (last 200)', value: risky.length }]} />
      <div className="g2 stg" style={{ alignItems: 'start' }}>
        <div className="gl cd"><h3 style={{ fontSize: 19 }}>Recent alerts</h3>
          <div style={{ marginTop: 12 }}>
            {risky.slice(0, 10).map((e) => <div key={e.id} style={{ display: 'flex', gap: 12, padding: '11px 0', borderTop: '1px solid var(--gb)', fontSize: 14 }}><span style={{ flex: 1 }}><div>{e.action.replace(/[._]/g, ' ')}</div><div className="mut" style={{ fontSize: 12 }}>{who.get(e.actor_id as string) ?? 'System'}</div></span><span className="mut" style={{ fontSize: 12 }}>{when(e.created_at)}</span></div>)}
            {risky.length === 0 && <div className="mut" style={{ fontSize: 14 }}>No sensitive events recorded.</div>}
          </div></div>
        <div style={{ display: 'grid', gap: 16 }}>
          <div className="gl cd"><div className="mono mut" style={{ marginBottom: 12 }}>Review in Supabase</div>
            {CHECKLIST.map(([t, d]) => <div key={t} style={{ padding: '10px 0', borderTop: '1px solid var(--gb)' }}><div style={{ fontSize: 14 }}>{t}</div><div className="mut" style={{ fontSize: 12, marginTop: 2 }}>{d}</div></div>)}</div>
          <div className="gl cd"><div className="mono mut" style={{ marginBottom: 12 }}>Access tokens</div>
            {tokens.map((t) => <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '8px 0', fontSize: 14 }}><span>{t.name}<span className="mut" style={{ fontSize: 12 }}> · {who.get(t.user_id as string) ?? ''}</span></span><span className="mut" style={{ fontSize: 12 }}>{t.scope === 'read' ? 'Read' : 'Read and write'} · expires {when(t.expires_at)}</span></div>)}
            {tokens.length === 0 && <div className="mut" style={{ fontSize: 14 }}>No active tokens you can see.</div>}</div>
        </div>
      </div>
    </>
  );
}
