import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getAccess } from '@/lib/access';
import { createClient } from '@/lib/supabase/server';
import AuthShell from '@/components/AuthShell';

const ROLE: Record<string, string> = { group_owner: 'Group owner', group_admin: 'Group administrator', company_admin: 'Company administrator', manager: 'Manager', member: 'Employee', client: 'Client', vendor: 'Vendor' };
type Dest = { href: string; name: string; role: string; color: string };

// Sends each person to the right place. With one place to go it opens it; with several it shows the design's "Choose a workspace" list.
export default async function WorkspaceEntry() {
  const a = await getAccess();
  if (!a) redirect('/login');
  // Founders/CEOs land straight in HQ and choose where to go from there;
  // no organization/company picker. Workers land in their own company.
  if (a.isHq) redirect('/hq');
  const supabase = await createClient();
  const [{ data: mem }, { data: seller }] = await Promise.all([
    supabase.from('memberships').select('company_id, role').eq('user_id', a.user.id),
    supabase.from('vendors').select('id').eq('user_id', a.user.id).maybeSingle(),
  ]);
  const roleOf = (cid: string | null) => ROLE[(mem ?? []).find((m) => m.company_id === cid)?.role ?? ''] ?? (cid && a.isHq ? 'HQ access' : 'Member');
  const dests: Dest[] = [
    ...(a.isHq ? [{ href: '/hq', name: 'Group HQ', role: roleOf(null), color: 'var(--ac)' }] : []),
    ...a.staff.map((c) => ({ href: `/c/${c.slug}`, name: c.name, role: roleOf(c.id), color: c.accent })),
    ...a.clients.map((c) => ({ href: `/portal/${c.slug}`, name: `${c.name} client portal`, role: 'Client', color: c.accent })),
    ...(seller ? [{ href: '/sell/dashboard', name: 'Seller hub', role: 'Seller', color: 'var(--ac)' }] : []),
  ];
  if (dests.length === 1) redirect(dests[0].href);
  if (dests.length === 0) return (
    <AuthShell>
      <div style={{ display: 'grid', gap: 18 }}>
        <div><div className="mono kick">Sign in</div><h1 style={{ fontSize: 32, marginTop: 10 }}>No access yet</h1><p className="mut" style={{ fontSize: 15, margin: '8px 0 0', lineHeight: 1.5 }}>Your account is not linked to a company. Ask your company admin to invite you.</p></div>
        <form action="/auth/signout" method="post"><button className="pb" style={{ height: 48, width: '100%' }}>Sign out</button></form>
      </div>
    </AuthShell>);
  return (
    <AuthShell>
      <div style={{ display: 'grid', gap: 12 }}>
        <div style={{ marginBottom: 8 }}><div className="mono kick">Signed in</div><h1 style={{ fontSize: 32, marginTop: 10 }}>Choose a workspace</h1><p className="mut" style={{ fontSize: 15, margin: '8px 0 0' }}>You can switch any time from the top bar.</p></div>
        {dests.map((d) => (
          <Link key={d.href} href={d.href} className="opt">
            <i className="dot" style={{ background: d.color, width: 12, height: 12 }} />
            <span style={{ flex: 1 }}><b style={{ fontWeight: 500 }}>{d.name}</b><br /><span className="mut" style={{ fontSize: 13 }}>{d.role}</span></span>
            <span style={{ color: 'var(--ac)' }}>&rarr;</span>
          </Link>))}
      </div>
    </AuthShell>
  );
}
