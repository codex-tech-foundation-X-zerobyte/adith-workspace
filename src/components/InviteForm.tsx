import { invite } from '@/lib/invite';
import type { CompanyLite } from '@/lib/access';
import { createClient } from '@/lib/supabase/server';

// Invite someone into a company, collecting their profile up front: full name,
// job title and department, so their person page is real from day one.
// Server action calls the invite-user Edge Function as the signed-in person.
export default async function InviteForm({ companies, back, fixedCompany }: { companies: CompanyLite[]; back: string; fixedCompany?: string }) {
  const supabase = await createClient();
  let dq = supabase.from('departments').select('id, name, company_id, companies(name)').order('name');
  if (fixedCompany) dq = dq.eq('company_id', fixedCompany);
  const { data: depts } = await dq;
  const one = <T,>(x: T | T[] | null) => (Array.isArray(x) ? x[0] : x) ?? null;
  return (
    <form action={invite} className="row2" style={{ marginTop: 16 }}>
      <input type="hidden" name="back" value={back} />
      <div><label htmlFor="full_name" className="mut" style={{ fontSize: 13 }}>Full name</label><input id="full_name" name="full_name" required maxLength={120} autoComplete="name" style={{ marginBottom: 0 }} /></div>
      <div><label htmlFor="email" className="mut" style={{ fontSize: 13 }}>Email</label><input id="email" name="email" type="email" required maxLength={200} style={{ marginBottom: 0 }} /></div>
      <div><label htmlFor="job_title" className="mut" style={{ fontSize: 13 }}>Job title</label><input id="job_title" name="job_title" maxLength={120} placeholder="Frontend developer" style={{ marginBottom: 0 }} /></div>
      {fixedCompany ? <input type="hidden" name="company_id" value={fixedCompany} /> : (
        <div><label htmlFor="company_id" className="mut" style={{ fontSize: 13 }}>Company</label><br />
          <select id="company_id" name="company_id" required style={{ width: '100%' }}>{companies.map((c) => (<option key={c.id} value={c.id}>{c.name}</option>))}</select></div>)}
      <div><label htmlFor="department_id" className="mut" style={{ fontSize: 13 }}>Department</label><br />
        <select id="department_id" name="department_id" style={{ width: '100%' }}>
          <option value="">No department yet</option>
          {(depts ?? []).map((d) => <option key={d.id} value={d.id}>{fixedCompany ? d.name : `${one(d.companies as { name: string } | { name: string }[] | null)?.name ?? ''} · ${d.name}`}</option>)}
        </select></div>
      <div><label htmlFor="role" className="mut" style={{ fontSize: 13 }}>Role</label><br />
        <select id="role" name="role" style={{ width: '100%' }}>
          <option value="member">Member</option><option value="manager">Manager</option><option value="company_admin">Company admin</option>
          <option value="client">Client</option><option value="vendor">Vendor</option></select></div>
      <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 13, flex: '1 1 100%' }}>
        <input type="checkbox" name="department_admin" value="1" style={{ width: 18, height: 18, marginTop: 2 }} />
        <span><b>Department admin</b><br /><span className="mut">Yes: they lead the department chosen above — they manage its members and tools, and their workspace is built around it. No: ordinary department member. Needs a department; placement is live before they first sign in.</span></span>
      </label>
      {!fixedCompany && (
        <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 13, flex: '1 1 100%' }}>
          <input type="checkbox" name="hq_access" value="1" style={{ width: 18, height: 18, marginTop: 2 }} />
          <span><b>HQ access — co-founder</b><br /><span className="mut">Group HQ plus all three companies (Sephry, Sterling, Rizzbase). Choose their own company above and Company admin role. Only the group owner can grant this; it does not make them group owner.</span></span>
        </label>)}
      <span className="mut" style={{ fontSize: 13, flex: '1 1 100%' }}>They get a worker ID to sign in with, plus a set-password link that expires in 24 hours. You copy and send both; no email is sent.</span>
      <button className="btn pri" type="submit">Create invite link</button>
    </form>
  );
}
