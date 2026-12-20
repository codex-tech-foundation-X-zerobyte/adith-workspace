import Link from 'next/link';
import { PageHead } from './Bits';
import PushSettings from './PushSettings';
import { markAllRead, markRead } from '@/app/notifications-actions';
import { when } from '@/lib/names';

export type Notif = { id: string; kind: string; title: string; body: string | null; href: string | null; read_at: string | null; created_at: string };

// Bell list: unread first-class, tap opens the right place and marks it read.
export default function NotificationsView({ items, back }: { items: Notif[]; back: string }) {
  const unread = items.filter((n) => !n.read_at).length;
  return (
    <>
      <PageHead title="Notifications" sub={unread ? `${unread} unread` : 'All caught up'}
        right={unread > 0 ? <form action={markAllRead.bind(null, back)}><button className="pb" style={{ height: 38 }}>Mark all read</button></form> : undefined} />
      <div className="gl cd stg">
        {items.length === 0 && <p className="mut" style={{ fontSize: 14, margin: 0 }}>Nothing yet. Task assignments, approvals, meetings and decisions will appear here.</p>}
        {items.map((n) => (
          <div key={n.id} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: '12px 0', borderTop: '1px solid var(--gb)' }}>
            <i className="dot" style={{ marginTop: 7, background: n.read_at ? 'transparent' : 'var(--ac)', border: '1px solid var(--gb)' }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <Link href={n.href || back} style={{ color: 'inherit', textDecoration: 'none', fontSize: 15 }}>{n.title}</Link>
              {n.body && <div className="mut" style={{ fontSize: 13, marginTop: 2 }}>{n.body}</div>}
              <div className="mut" style={{ fontSize: 12, marginTop: 4 }}>{when(n.created_at)}</div>
            </div>
            {!n.read_at && (
              <form action={markRead.bind(null, n.id, back)}>
                <button className="pb" style={{ height: 32, fontSize: 12 }}>Mark read</button>
              </form>
            )}
          </div>
        ))}
      </div>
      <PushSettings />
    </>
  );
}
