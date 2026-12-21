import { createClient } from '@/lib/supabase/server';
import { RichText } from '@/components/Markdown';
import { when } from '@/lib/names';
import { openNotification } from '@/app/notifications-actions';

// The client's own notifications (presentation invites, request replies).
export default async function PortalNotifications({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: rows } = user
    ? await supabase.from('office_notifications').select('id, title, body, href, read_at, created_at')
        .eq('recipient_id', user.id).order('created_at', { ascending: false }).limit(50)
    : { data: [] };
  return (
    <>
      <h1 style={{ fontSize: 36 }}>Notifications</h1>
      {(rows ?? []).length === 0 ? <p className="mut">Nothing yet. Presentation invites and replies to your requests will appear here.</p> : (
        <table><tbody>{(rows ?? []).map((n) => (
          <tr key={n.id}>
            <td>
              <form action={openNotification.bind(null, n.id, n.href, `/portal/${slug}/notifications`)}>
                <button type="submit" style={{ background: 'none', border: 0, padding: 0, textAlign: 'left', color: 'var(--ink)', cursor: 'pointer', font: 'inherit' }}>
                  <span style={{ fontWeight: n.read_at ? 400 : 600 }}>{n.title}</span>
                  {n.body && <div className="mut" style={{ fontSize: 13 }}><RichText text={n.body} /></div>}
                </button>
              </form>
            </td>
            <td className="mut">{when(n.created_at)}</td>
          </tr>))}</tbody></table>)}
    </>
  );
}
