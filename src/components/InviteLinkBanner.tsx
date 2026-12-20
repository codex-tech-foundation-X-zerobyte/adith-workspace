import { cookies } from 'next/headers';
import CopyText from '@/components/CopyText';

// Shows the direct set-password link right after an invite, so the admin can
// copy and send it themselves (WhatsApp etc). No email is sent or waited for.
// Link lives only in a 10-minute httpOnly cookie, never in the URL.
export default async function InviteLinkBanner() {
  const jar = await cookies();
  const link = jar.get('invite_link')?.value;
  if (!link) return null;
  const email = jar.get('invite_email')?.value;
  return (
    <div role="status" style={{ border: '1px solid var(--ac)', borderRadius: 12, padding: 14, marginTop: 12, display: 'grid', gap: 8 }}>
      <b>Access is ready{email ? ` for ${email}` : ''}. Copy this set-password link and send it to them:</b>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input readOnly value={link} aria-label="Set-password link" style={{ flex: '1 1 260px', marginBottom: 0 }} />
        <CopyText text={link} label="Copy link" />
      </div>
      <span className="mut" style={{ fontSize: 13 }}>They open it, set their own password, and enter the workspace. Single use and it expires — if it stops working, invite again for a fresh link. No email was sent.</span>
    </div>
  );
}
