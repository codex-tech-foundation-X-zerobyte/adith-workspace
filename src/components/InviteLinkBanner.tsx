import { cookies } from 'next/headers';
import CopyText from '@/components/CopyText';

// Shows the worker ID and direct set-password link right after an invite, so
// the admin can copy and send both themselves (WhatsApp etc). No email is
// sent or waited for. Link lives only in a 10-minute httpOnly cookie, never
// in the URL; the link itself expires in 24 hours.
export default async function InviteLinkBanner() {
  const jar = await cookies();
  const link = jar.get('invite_link')?.value;
  if (!link) return null;
  const email = jar.get('invite_email')?.value;
  const workerId = jar.get('invite_worker_id')?.value;
  return (
    <div role="status" style={{ border: '1px solid var(--ac)', borderRadius: 12, padding: 14, marginTop: 12, display: 'grid', gap: 8 }}>
      <b>Access is ready{email ? ` for ${email}` : ''}. Send them their worker ID and this set-password link:</b>
      {workerId && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <span className="mut" style={{ fontSize: 13 }}>Worker ID</span>
          <input readOnly value={workerId} aria-label="Worker ID" style={{ flex: '0 1 220px', marginBottom: 0, fontFamily: 'monospace' }} />
          <CopyText text={workerId} label="Copy ID" />
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input readOnly value={link} aria-label="Set-password link" style={{ flex: '1 1 260px', marginBottom: 0 }} />
        <CopyText text={link} label="Copy link" />
      </div>
      <span className="mut" style={{ fontSize: 13 }}>They open the link, set their own password, then sign in with their worker ID (or email) and that password. The link is single use and expires in 24 hours — if it stops working, invite again for a fresh one. No email was sent.</span>
    </div>
  );
}
