import InviteLinkBanner from '@/components/InviteLinkBanner';
import { resetPasswordLink, changeMemberRole, removeMember } from '@/app/member-admin-actions';

const LABEL: Record<string, string> = { company_admin: 'Company admin', manager: 'Manager', member: 'Member', client: 'Client', vendor: 'Vendor' };

// Manage this person's access, on their profile where Samuel looks for it:
// password reset / resend-invite link, role, remove access. Rendered only
// for admins who may actually do it (group owner, or this company's real
// admin — never a read-only co-founder); the database and edge function
// re-check every action.
export default function MemberAdminPanel({ back, name, userId, membershipId, role, companyName, canReset, canManage, sp }: {
  back: string; name: string; userId: string; membershipId: string; role: string;
  companyName: string; canReset: boolean; canManage: boolean;
  sp: { reset?: string; saved?: string; removed?: string; error?: string; msg?: string };
}) {
  if (!canReset && !canManage) return null;
  return (
    <section className="gl cd" style={{ display: 'grid', gap: 14 }} aria-label={`Manage access for ${name}`}>
      <div>
        <h2 style={{ fontSize: 18, margin: 0 }}>Manage access</h2>
        <p className="mut" style={{ fontSize: 14, margin: '6px 0 0' }}>
          {canManage
            ? `You administer ${companyName}, so you can reset ${name.split(' ')[0]}'s password, change their role, or remove their access here.`
            : `As group owner you can generate a password reset link for ${name.split(' ')[0]} here.`}
        </p>
      </div>
      {sp.reset && <p role="status" style={{ color: 'var(--ac)', margin: 0 }}>Reset link ready. Copy it below and send it to them; it expires in 24 hours and works once. Their worker ID is with it.</p>}
      {sp.saved && <p role="status" style={{ color: 'var(--ac)', margin: 0 }}>Role saved.</p>}
      {sp.removed && <p role="status" style={{ color: 'var(--ac)', margin: 0 }}>Access removed.</p>}
      {sp.error && <p role="alert" style={{ color: 'var(--no)', margin: 0 }}>{sp.msg || 'That did not work. Check your access.'}</p>}
      <InviteLinkBanner />
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        {canReset && (
          <form action={resetPasswordLink.bind(null, back, userId)}>
            <button className="pb pri" type="submit">Generate password reset link</button>
          </form>
        )}
        {canReset && <span className="mut" style={{ fontSize: 13 }}>Also resends their invite if they never set a password. No email is sent; you send the link yourself.</span>}
      </div>
      {canManage && LABEL[role] && (
        <form action={changeMemberRole.bind(null, back, membershipId)} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <label htmlFor="member-role" style={{ fontSize: 14 }}>Role in {companyName}</label>
          <select id="member-role" name="role" defaultValue={role} style={{ flex: '0 1 220px' }}>
            {Object.entries(LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <button className="pb" type="submit">Save role</button>
        </form>
      )}
      {canManage && LABEL[role] && (
        <details>
          <summary className="mut" style={{ fontSize: 13 }}>Remove access to {companyName}</summary>
          <form action={removeMember.bind(null, back, membershipId)} style={{ marginTop: 8, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <button className="pb" type="submit" style={{ color: 'var(--no)' }}>Yes, remove from {companyName}</button>
            <span className="mut" style={{ fontSize: 13 }}>Their account and other companies stay. You can invite them again later.</span>
          </form>
        </details>
      )}
    </section>
  );
}
