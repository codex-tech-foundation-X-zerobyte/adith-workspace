import { invite } from '@/lib/invite';
import type { CompanyLite } from '@/lib/access';

// Invite someone into a company. Server action calls the invite-user Edge Function as the signed-in person.
export default function InviteForm({ companies, back, fixedCompany }: { companies: CompanyLite[]; back: string; fixedCompany?: string }) {
  return (
    <form action={invite} className="row2" style={{ marginTop: 16 }}>
      <input type="hidden" name="back" value={back} />
      <div><label htmlFor="email" className="mut" style={{ fontSize: 13 }}>Email</label><input id="email" name="email" type="email" required maxLength={200} style={{ marginBottom: 0 }} /></div>
      {fixedCompany ? <input type="hidden" name="company_id" value={fixedCompany} /> : (
        <div><label htmlFor="company_id" className="mut" style={{ fontSize: 13 }}>Company</label><br />
          <select id="company_id" name="company_id" required style={{ width: '100%' }}>{companies.map((c) => (<option key={c.id} value={c.id}>{c.name}</option>))}</select></div>)}
      <div><label htmlFor="role" className="mut" style={{ fontSize: 13 }}>Role</label><br />
        <select id="role" name="role" style={{ width: '100%' }}>
          <option value="member">Member</option><option value="manager">Manager</option><option value="company_admin">Company admin</option>
          <option value="client">Client</option><option value="vendor">Vendor</option></select></div>
      <button className="btn pri" type="submit">Send invite</button>
    </form>
  );
}
