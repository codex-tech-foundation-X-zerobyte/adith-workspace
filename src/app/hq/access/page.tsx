import Link from 'next/link';
import InviteLinkBanner from '@/components/InviteLinkBanner';
import { getAccess } from '@/lib/access';
import { createClient } from '@/lib/supabase/server';
import InviteForm from '@/components/InviteForm';
import { PageHead } from '@/components/ws/Bits';
import Avatar from '@/components/ws/Avatar';
import { resetPasswordLink } from '@/app/member-admin-actions';
import { when } from '@/lib/names';
import { changeRole, removeMembership, grantHq, revokeHq } from './actions';
import { placeInDepartment, removeFromDepartment } from '@/app/department-actions';

const LABEL: Record<string, string> = { group_owner: 'Group owner', group_admin: 'Group admin', company_admin: 'Company admin', manager: 'Manager', member: 'Member', client: 'Client', vendor: 'Vendor' };
const EDITABLE = ['company_admin', 'manager', 'member', 'client', 'vendor'];
type M = { id: string; user_id: string; role: string; company_id: string | null; created_at: string };

// Users and access (design view 21): every person with every membership, and who can change what.
// MFA status and suspension are not shown: they live in Supabase Auth and are not readable from here.
export default async function Access({ searchParams }: { searchParams: Promise<{ u?: string; invited?: string; error?: string; msg?: string; saved?: string; removed?: string; reset?: string }> }) {
  const [sp, a, supabase] = await Promise.all([searchParams, getAccess(), createClient()]);
  const [{ data: ms }, { data: cos }, { data: ps }, { data: deptRows }, { data: junction }] = await Promise.all([
    supabase.from('memberships').select('id, user_id, role, company_id, created_at').limit(2000),
    supabase.from('companies').select('id, name, accent'), supabase.from('profiles').select('id, full_name, email, avatar_url'),
    supabase.from('departments').select('id, name, company_id').order('name'),
    supabase.from('membership_departments').select('membership_id, department_id, is_admin, is_primary'),
  ]);
  const deptName = new Map((deptRows ?? []).map((d) => [d.id as string, d.name as string]));
  const placementOf = (mid: string) => (junction ?? []).filter((j) => j.membership_id === mid);
  const co = new Map((cos ?? []).map((c) => [c.id as string, c])), pr = new Map((ps ?? []).map((p) => [p.id as string, p]));
  const byUser = new Map<string, M[]>(); for (const m of (ms ?? []) as M[]) byUser.set(m.user_id, [...(byUser.get(m.user_id) ?? []), m]);
  const people = Array.from(byUser, ([id, list]) => ({ id, name: pr.get(id)?.full_name || pr.get(id)?.email || 'Colleague', email: pr.get(id)?.email ?? '', avatarUrl: pr.get(id)?.avatar_url ?? null, list })).sort((x, y) => x.name.localeCompare(y.name));
  const sel = people.find((p) => p.id === sp.u) ?? people[0];
  return (
    <>
      <PageHead title="Users and access" sub="Invitations, roles and memberships across companies."
        right={<details className="npd" open={!!sp.invited || !!sp.reset || (!!sp.error && !sp.u)}><summary className="pb pri">Invite user</summary>
          <div className="npf"><InviteForm companies={a?.companies ?? []} back="/hq/access" /></div>
          {sp.reset && <p role="status" style={{ color: 'var(--ac)' }}>Reset link ready below. Copy and send it; it expires in 24 hours.</p>}{sp.invited && <p role="status" style={{ color: 'var(--ac)' }}>{sp.invited === 'existing' ? 'This person already has an account, so they now have access.' : 'Invite ready. Copy the set-password link below and send it to them.'}</p>}
          {sp.error && !sp.u && <p role="alert" style={{ color: 'var(--no)' }}>{sp.msg || 'The invite could not be sent.'}</p>}<InviteLinkBanner /></details>} />
      <div className="stg" style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 340px', gap: 16, alignItems: 'start' }} >
        <div className="gl" style={{ padding: '6px 0', overflow: 'hidden' }}>
          <div className="tr mono mut" style={{ borderTop: 0, fontSize: 11, gridTemplateColumns: '2fr 3fr' }}><span>Person</span><span>Memberships</span></div>
          {people.map((p) => (
            <Link key={p.id} href={`/hq/access?u=${p.id}`} className="tr" style={{ gridTemplateColumns: '2fr 3fr', textDecoration: 'none', color: 'inherit', background: sel?.id === p.id ? 'var(--gh)' : undefined }}>
              <span style={{ display: 'flex', gap: 12, alignItems: 'center', minWidth: 0 }}><Avatar name={p.name} url={p.avatarUrl} size={34} /><span style={{ minWidth: 0 }}><div style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name}</div><div className="mut" style={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.email}</div></span></span>
              <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{p.list.map((m) => <span key={m.id} className="chip" style={{ color: co.get(m.company_id ?? '')?.accent }}>{m.company_id ? co.get(m.company_id)?.name : 'Group'} · {LABEL[m.role] ?? m.role}</span>)}</span>
            </Link>))}
        </div>
        {sel && (
          <div className="gl cd">
            <div className="mono mut">Selected</div>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', margin: '14px 0 6px' }}><Avatar name={sel.name} url={sel.avatarUrl} size={40} /><div><div style={{ fontSize: 18 }}>{sel.name}</div><div className="mut" style={{ fontSize: 13 }}>{sel.email}</div></div></div>
            {a?.isGroupOwner && sel.id !== a.user.id && (
              <form action={resetPasswordLink.bind(null, '/hq/access', sel.id)} style={{ marginTop: 10 }}>
                <button className="pb" type="submit" style={{ width: '100%' }}>Generate password reset link</button>
                <p className="mut" style={{ fontSize: 12, margin: '6px 0 0' }}>24-hour set-password link to copy and send. Also resends their invite.</p>
              </form>)}
            {sp.saved && <p role="status" style={{ color: 'var(--ac)', fontSize: 13 }}>Saved.</p>}{sp.removed && <p role="status" style={{ color: 'var(--ac)', fontSize: 13 }}>Access removed.</p>}{sp.error && sp.u && <p role="alert" style={{ color: 'var(--no)', fontSize: 13 }}>That did not work. Check your access.</p>}
            <div style={{ display: 'grid', gap: 14, marginTop: 16 }}>
              {sel.list.map((m) => (
                <div key={m.id} style={{ padding: 14, borderRadius: 14, background: 'var(--gh)', border: '1px solid var(--gb)' }}>
                  <div style={{ fontSize: 14 }}>{m.company_id ? co.get(m.company_id)?.name : 'Whole group'}</div>
                  <div className="mut" style={{ fontSize: 12, marginTop: 2 }}>Since {when(m.created_at)}</div>
                  {EDITABLE.includes(m.role) && m.company_id ? (
                    <form action={changeRole.bind(null, sel.id, m.id)} style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                      <select name="role" defaultValue={m.role} aria-label="Role" style={{ flex: 1 }}>{EDITABLE.map((r) => <option key={r} value={r}>{LABEL[r]}</option>)}</select>
                      <button className="pb" type="submit">Save</button>
                    </form>) : <div className="chip" style={{ marginTop: 10 }}>{LABEL[m.role] ?? m.role}</div>}
                  {m.role === 'group_admin' && !m.company_id && a?.isGroupOwner && (
                    <details style={{ marginTop: 10 }}><summary className="mut" style={{ fontSize: 13, cursor: 'pointer' }}>Remove HQ access</summary>
                      <form action={revokeHq.bind(null, sel.id, m.id)} style={{ marginTop: 8 }}><button className="pb" style={{ color: 'var(--no)' }}>Yes, remove HQ access</button></form></details>)}
                  {m.company_id && ['company_admin','manager','member'].includes(m.role) && (
                    <div style={{ marginTop: 12 }}>
                      <div className="mono mut" style={{ fontSize: 11 }}>Departments</div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                        {placementOf(m.id).map((j) => (
                          <span key={j.department_id} className="chip" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                            {deptName.get(j.department_id) ?? 'Department'}{j.is_primary ? ' · primary' : ''}{j.is_admin ? ' · admin' : ''}
                            <form action={removeFromDepartment.bind(null, `/hq/access?u=${sel.id}`)} style={{ display: 'inline' }}>
                              <input type="hidden" name="membership_id" value={m.id} /><input type="hidden" name="department_id" value={j.department_id} />
                              <button type="submit" aria-label={`Remove from ${deptName.get(j.department_id) ?? 'department'}`} style={{ background: 'none', border: 0, color: 'inherit', cursor: 'pointer', padding: 0 }}>×</button>
                            </form>
                          </span>))}
                        {placementOf(m.id).length === 0 && <span className="mut" style={{ fontSize: 12 }}>No department yet — full workspace until placed.</span>}
                      </div>
                      <form action={placeInDepartment.bind(null, `/hq/access?u=${sel.id}`)} style={{ display: 'grid', gap: 8, marginTop: 10 }}>
                        <input type="hidden" name="membership_id" value={m.id} />
                        <select name="department_id" required aria-label="Department" style={{ width: '100%' }}>
                          {(deptRows ?? []).filter((d) => d.company_id === m.company_id).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                        </select>
                        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
                          <input type="checkbox" name="is_admin" value="1" style={{ width: 16, height: 16 }} /> Department admin
                        </label>
                        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
                          <input type="checkbox" name="is_primary" value="1" style={{ width: 16, height: 16 }} /> Primary department
                        </label>
                        <button className="pb" type="submit">Place in department</button>
                      </form>
                    </div>)}
                  {EDITABLE.includes(m.role) && m.company_id && (
                    <details style={{ marginTop: 10 }}><summary className="mut" style={{ fontSize: 13, cursor: 'pointer' }}>Remove access</summary>
                      <form action={removeMembership.bind(null, sel.id, m.id)} style={{ marginTop: 8 }}><button className="pb" style={{ color: 'var(--no)' }}>Yes, remove from {co.get(m.company_id)?.name}</button></form></details>)}
                </div>))}
              {a?.isGroupOwner && !sel.list.some((m) => !m.company_id) && (
                <form action={grantHq.bind(null, sel.id)}>
                  <button className="pb pri" type="submit" style={{ width: '100%' }}>Grant HQ access (co-founder)</button>
                  <p className="mut" style={{ fontSize: 12, margin: '8px 0 0' }}>HQ plus all three companies. Does not make them group owner.</p>
                </form>)}
            </div>
          </div>)}
      </div>
    </>
  );
}
