import Link from 'next/link';
import { PageHead } from './Bits';
import TestNotificationButton from './TestNotificationButton';
import { markAllRead, markRead, openNotification } from '@/app/notifications-actions';
import { when } from '@/lib/names';

export type Notif = { id: string; kind: string; title: string; body: string | null; href: string | null; read_at: string | null; created_at: string };

const KIND: Record<string, string> = {
  presence: 'Presence', presence_in: 'Check-in', presence_out: 'Check-out', projects: 'Project', tasks: 'Task', documents: 'Document',
  meetings: 'Meeting', approvals: 'Approval', announcements: 'Decision',
  people: 'People', finance: 'Finance', requests: 'Client request',
  presentations: 'Presentation', chat: 'Chat', test: 'Test', general: 'ADITH',
};

// The bell opens what was RECEIVED (Samuel, Batch D): the list is the page.
// Settings live in Settings; this page only links there and offers the test.
export default function NotificationsView({ items, back, settingsHref }: { items: Notif[]; back: string; settingsHref: string }) {
  const unread = items.filter((n) => !n.read_at).length;
  return (
    <>
      <PageHead title="Notifications" sub={unread ? `${unread} unread` : 'All caught up'}
        right={unread > 0 ? <form action={markAllRead.bind(null, back)}><button className="pb" style={{ height: 38 }}>Mark all read</button></form> : undefined} />
      <div className="gl cd stg">
        {items.length === 0 && (
          <p className="mut" style={{ fontSize: 14, margin: 0, lineHeight: 1.6 }}>
            Nothing yet. Check-ins and check-outs, projects, tasks, documents, meetings, approvals, decisions and
            everything else that happens in your company will appear here, and as push on devices you switch on.
          </p>
        )}
        {items.map((n, i) => (
          <div key={n.id} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: '12px 0', borderTop: i === 0 ? 'none' : '1px solid var(--gb)', opacity: n.read_at ? 0.72 : 1 }}>
            <i className="dot" style={{ marginTop: 7, flexShrink: 0, background: n.read_at ? 'transparent' : 'var(--ac)', border: '1px solid var(--gb)' }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <form action={openNotification.bind(null, n.id, n.href, back)}>
                <button type="submit" style={{ background: 'none', border: 0, padding: 0, margin: 0, color: 'inherit', font: 'inherit', fontSize: 15, fontWeight: n.read_at ? 400 : 600, textAlign: 'left', cursor: 'pointer', overflowWrap: 'anywhere' }}>
                  {n.title}
                </button>
              </form>
              {n.body && <p className="mut tsk-clamp" style={{ fontSize: 13, lineHeight: 1.55, margin: '2px 0 0' }}>{n.body}</p>}
              <div className="mut" style={{ fontSize: 12, marginTop: 5, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <span className="chip" style={{ fontSize: 11, color: /checked out|check-out/i.test(n.title) ? 'var(--no)' : /checked in|check-in/i.test(n.title) ? 'var(--cb)' : undefined }}>{n.kind === 'presence' ? (/checked out|check-out/i.test(n.title) ? 'Check-out' : /checked in|check-in/i.test(n.title) ? 'Check-in' : 'Presence') : KIND[n.kind] ?? 'ADITH'}</span>
                <span>{when(n.created_at)}</span>
                {!n.read_at && <span>Unread</span>}
              </div>
            </div>
            {!n.read_at && (
              <form action={markRead.bind(null, n.id, back)} style={{ flexShrink: 0 }}>
                <button className="pb" style={{ height: 32, fontSize: 12 }}>Mark read</button>
              </form>
            )}
          </div>
        ))}
      </div>
      <div className="gl cd stg" style={{ display: 'flex', gap: 14, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 260px', minWidth: 0 }}>
          <h3 style={{ fontSize: 16, margin: 0 }}>Check delivery</h3>
          <p className="mut" style={{ fontSize: 13, lineHeight: 1.55, margin: '6px 0 0' }}>
            Send yourself a test to confirm in-app and push delivery on this device.
            Which events notify you, and push on each device, are set in notification settings.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <TestNotificationButton />
          <Link className="pb" href={settingsHref} style={{ height: 38, display: 'inline-grid', placeItems: 'center' }}>Notification settings</Link>
        </div>
      </div>
    </>
  );
}
