import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getAccess } from '@/lib/access';
import { createClient } from '@/lib/supabase/server';
import CopyText from '@/components/CopyText';
import ProfileEditor from '@/components/ProfileEditor';
import Avatar from '@/components/ws/Avatar';
import PushSettings from '@/components/ws/PushSettings';

export const metadata = { title: 'Your profile' };

const ROLE: Record<string, string> = { group_owner: 'Group owner', group_admin: 'Group administrator', company_admin: 'Company administrator', manager: 'Manager', member: 'Employee', client: 'Client', vendor: 'Vendor' };

// Your own profile and account: edit name/bio/picture/phone, change your
// password, your worker ID, and exactly what access you hold (HQ, each
// company read/write vs read-only, departments and department-admin).
// Co-founders see other companies read-only unless the owner grants write.
export default async function AccountPage() {
  const a = await getAccess();
  if (!a) redirect('/login');
  const supabase = await createClient();
  const [{ data: wid }, { data: cidRow }, { data: profile }, { data: placements }, { data: departments }, { data: myMs }] = await Promise.all([
    supabase.from('worker_ids').select('worker_id').eq('user_id', a.user.id).maybeSingle(),
    supabase.from('client_ids').select('client_id, status').eq('user_id', a.user.id).maybeSingle(),
    supabase.from('profiles').select('full_name, job_title, phone, location, bio, skills, avatar_url').eq('id', a.user.id).maybeSingle(),
    supabase.from('membership_departments').select('membership_id, department_id, is_primary, is_admin'),
    supabase.from('departments').select('id, name, company_id'),
    supabase.from('memberships').select('id, company_id').eq('user_id', a.user.id),
  ]);
  const roleOf = (cid: string | null) => ROLE[a.memberships.find((m) => m.company_id === cid)?.role ?? ''] ?? '';
  const deptName = new Map((departments ?? []).map((d) => [d.id, d.name]));
  const companyOfMembership = new Map((myMs ?? []).map((m) => [m.id, m.company_id]));
  const myDepts = (placements ?? [])
    .filter((p) => companyOfMembership.has(p.membership_id))
    .map((p) => ({ name: deptName.get(p.department_id) ?? 'Department', primary: !!p.is_primary, admin: !!p.is_admin, companyId: companyOfMembership.get(p.membership_id) ?? null }))
    .sort((x, y) => Number(y.primary) - Number(x.primary));
  const deptsFor = (cid: string) => myDepts.filter((d) => d.companyId === cid);
  const name = profile?.full_name || 'Your profile';
  return (
    <div style={{ display: 'grid', gap: 16, padding: '24px 0 48px' }}>
      <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
        <Avatar name={name} url={profile?.avatar_url} size={64} />
        <div style={{ minWidth: 0 }}>
          <div className="mono kick">Your profile</div>
          <h1 style={{ fontSize: 30, margin: '6px 0 0' }}>{name}</h1>
          <p className="mut" style={{ fontSize: 15, margin: '6px 0 0' }}>{profile?.job_title ? `${profile.job_title} · ` : ''}{a.user.email}</p>
        </div>
      </div>

      <ProfileEditor profile={{
        id: a.user.id, email: a.user.email ?? '', full_name: profile?.full_name ?? '',
        job_title: profile?.job_title ?? '', phone: profile?.phone ?? '', location: profile?.location ?? '',
        bio: profile?.bio ?? '', skills: profile?.skills ?? '', avatar_url: profile?.avatar_url ?? null,
      }} />

      <section className="gl" style={{ display: 'grid', gap: 10, border: '1px solid var(--bd)', borderRadius: 16, padding: 20 }} aria-label={cidRow?.client_id ? 'Client ID' : 'Worker ID'}>
        <h2 style={{ fontSize: 18, margin: 0 }}>{cidRow?.client_id ? 'Your client ID' : 'Your worker ID'}</h2>
        {cidRow?.client_id ? (
          <>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <input readOnly value={cidRow.client_id} aria-label="Your client ID" style={{ flex: '0 1 260px', marginBottom: 0, fontFamily: 'monospace', fontSize: 17 }} />
              <CopyText text={cidRow.client_id} label="Copy ID" />
            </div>
            <p className="mut" style={{ fontSize: 14, margin: 0 }}>Sign in with this client ID and your password, or with your email and the same password.{cidRow.status === 'disabled' ? ' Your client access is currently disabled; contact the company.' : ''}</p>
          </>
        ) : wid?.worker_id ? (
          <>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <input readOnly value={wid.worker_id} aria-label="Your worker ID" style={{ flex: '0 1 240px', marginBottom: 0, fontFamily: 'monospace', fontSize: 17 }} />
              <CopyText text={wid.worker_id} label="Copy ID" />
            </div>
            <p className="mut" style={{ fontSize: 14, margin: 0 }}>Sign in with this ID and your password, or with your email and the same password. Keep your password private; the ID alone cannot sign anyone in.</p>
          </>
        ) : (
          <p className="mut" style={{ fontSize: 14, margin: 0 }}>No ID yet. Ask your company admin or HQ to issue one; email sign-in still works.</p>
        )}
      </section>

      <section className="gl" style={{ display: 'grid', gap: 10, border: '1px solid var(--bd)', borderRadius: 16, padding: 20 }} aria-label="Your access">
        <h2 style={{ fontSize: 18, margin: 0 }}>Your access</h2>
        {a.isHq && (
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ flex: 1 }}><b style={{ fontWeight: 500 }}>Group HQ</b><span className="mut" style={{ display: 'block', fontSize: 13 }}>{roleOf(null)} · you land here when you sign in</span></span>
            <Link className="pb" href="/hq">Open HQ</Link>
            <Link className="pb" href="/hq/access">Users and access</Link>
          </div>
        )}
        {a.staff.map((c) => {
          const depts = deptsFor(c.id);
          const readOnly = a.readOnlyIds.has(c.id);
          return (
            <div key={c.id} style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', borderTop: '1px solid var(--bd)', paddingTop: 10 }}>
              <span style={{ flex: '1 1 260px', minWidth: 0 }}><b style={{ fontWeight: 500 }}>{c.name}</b>
                <span className="mut" style={{ display: 'block', fontSize: 13 }}>
                  {readOnly ? 'Read-only co-founder view' : `${roleOf(c.id) || 'Write access granted'} · read and write`}
                  {depts.length ? ` · ${depts.map((d) => `${d.name}${d.admin ? ' (department admin)' : ''}${d.primary ? ' · primary' : ''}`).join(', ')}` : ''}
                </span></span>
              <Link className="pb" href={`/c/${c.slug}`}>Open</Link>
              {a.adminIds.has(c.id) && <Link className="pb" href={`/c/${c.slug}/people`}>People and access</Link>}
            </div>);
        })}
        {a.clients.map((c) => (
          <div key={c.id} style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', borderTop: '1px solid var(--bd)', paddingTop: 10 }}>
            <span style={{ flex: 1 }}><b style={{ fontWeight: 500 }}>{c.name} client portal</b><span className="mut" style={{ display: 'block', fontSize: 13 }}>Client</span></span>
            <Link className="pb" href={`/portal/${c.slug}`}>Open</Link>
          </div>
        ))}
        {!a.isHq && a.staff.length === 0 && a.clients.length === 0 && (
          <p className="mut" style={{ fontSize: 14, margin: 0 }}>No company access yet. Ask your company admin to invite you.</p>
        )}
        <p className="mut" style={{ fontSize: 13, margin: '4px 0 0' }}>
          Giving someone access: company admins invite and manage people (roles, departments, password reset links, co-founder write grants) on that company&apos;s <b>People</b> page, and on each person&apos;s profile there.
          {a.isHq ? ' HQ-wide memberships live under Users and access.' : ''}
        </p>
      </section>
      <div id="notifications" style={{ scrollMarginTop: 24 }}><PushSettings /></div>
      <p className="mut" style={{ fontSize: 14, margin: 0 }}>AI assistants and MCP tokens are managed on the <Link href="/account/ai" style={{ color: 'var(--ac)' }}>AI and MCP page</Link>.</p>
    </div>
  );
}
