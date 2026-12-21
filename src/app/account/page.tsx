import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getAccess } from '@/lib/access';
import { createClient } from '@/lib/supabase/server';
import CopyText from '@/components/CopyText';

export const metadata = { title: 'Your account' };

const ROLE: Record<string, string> = { group_owner: 'Group owner', group_admin: 'Group administrator', company_admin: 'Company administrator', manager: 'Manager', member: 'Employee', client: 'Client', vendor: 'Vendor' };

// Your own account: worker ID for sign-in, email, and where you can work.
// Co-founders see other companies read-only unless the owner grants write.
export default async function AccountPage() {
  const a = await getAccess();
  if (!a) redirect('/login');
  const supabase = await createClient();
  const [{ data: wid }, { data: profile }] = await Promise.all([
    supabase.from('worker_ids').select('worker_id').eq('user_id', a.user.id).maybeSingle(),
    supabase.from('profiles').select('full_name, job_title').eq('id', a.user.id).maybeSingle(),
  ]);
  const roleOf = (cid: string | null) => ROLE[a.memberships.find((m) => m.company_id === cid)?.role ?? ''] ?? '';
  return (
    <div style={{ display: 'grid', gap: 16, padding: '24px 0 48px' }}>
      <div>
        <div className="mono kick">Account</div>
        <h1 style={{ fontSize: 30, margin: '10px 0 0' }}>{profile?.full_name || 'Your account'}</h1>
        <p className="mut" style={{ fontSize: 15, margin: '8px 0 0' }}>{profile?.job_title ? `${profile.job_title} · ` : ''}{a.user.email}</p>
      </div>
      <section className="gl" style={{ display: 'grid', gap: 10, border: '1px solid var(--bd)', borderRadius: 16, padding: 20 }} aria-label="Worker ID">
        <h2 style={{ fontSize: 18, margin: 0 }}>Your worker ID</h2>
        {wid?.worker_id ? (
          <>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <input readOnly value={wid.worker_id} aria-label="Your worker ID" style={{ flex: '0 1 240px', marginBottom: 0, fontFamily: 'monospace', fontSize: 17 }} />
              <CopyText text={wid.worker_id} label="Copy ID" />
            </div>
            <p className="mut" style={{ fontSize: 14, margin: 0 }}>Sign in with this ID and your password, or with your email and the same password. Keep your password private; the ID alone cannot sign anyone in.</p>
          </>
        ) : (
          <p className="mut" style={{ fontSize: 14, margin: 0 }}>No worker ID yet. Ask your company admin or HQ to issue one; email sign-in still works.</p>
        )}
      </section>
      <section className="gl" style={{ display: 'grid', gap: 10, border: '1px solid var(--bd)', borderRadius: 16, padding: 20 }} aria-label="Your access">
        <h2 style={{ fontSize: 18, margin: 0 }}>Your access</h2>
        {a.isHq && (
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ flex: 1 }}><b style={{ fontWeight: 500 }}>Group HQ</b><span className="mut" style={{ display: 'block', fontSize: 13 }}>{roleOf(null)} · you land here when you sign in</span></span>
            <Link className="pb" href="/hq">Open HQ</Link>
          </div>
        )}
        {a.staff.map((c) => (
          <div key={c.id} style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', borderTop: '1px solid var(--bd)', paddingTop: 10 }}>
            <span style={{ flex: 1 }}><b style={{ fontWeight: 500 }}>{c.name}</b>
              <span className="mut" style={{ display: 'block', fontSize: 13 }}>{a.readOnlyIds.has(c.id) ? 'Read-only co-founder view' : `${roleOf(c.id) || 'Write access granted'} · read and write`}</span></span>
            <Link className="pb" href={`/c/${c.slug}`}>Open</Link>
          </div>
        ))}
        {a.clients.map((c) => (
          <div key={c.id} style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', borderTop: '1px solid var(--bd)', paddingTop: 10 }}>
            <span style={{ flex: 1 }}><b style={{ fontWeight: 500 }}>{c.name} client portal</b><span className="mut" style={{ display: 'block', fontSize: 13 }}>Client</span></span>
            <Link className="pb" href={`/portal/${c.slug}`}>Open</Link>
          </div>
        ))}
        {!a.isHq && a.staff.length === 0 && a.clients.length === 0 && (
          <p className="mut" style={{ fontSize: 14, margin: 0 }}>No company access yet. Ask your company admin to invite you.</p>
        )}
      </section>
      <p className="mut" style={{ fontSize: 14, margin: 0 }}>AI assistants and MCP tokens are managed on the <Link href="/account/ai" style={{ color: 'var(--ac)' }}>AI and MCP page</Link>.</p>
    </div>
  );
}
