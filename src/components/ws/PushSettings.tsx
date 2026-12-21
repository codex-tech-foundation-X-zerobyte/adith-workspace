'use client';
import { useEffect, useState } from 'react';
import { browserClient } from '@/lib/supabase/browser';
import { currentSubscription, disablePush, enablePush, pushSupported, vapidPublicKey } from '@/lib/push';
import TestNotificationButton from './TestNotificationButton';

const KINDS: [string, string][] = [
  ['presence', 'Check-ins and check-outs'], ['projects', 'Projects'], ['tasks', 'Tasks'],
  ['documents', 'Documents'], ['meetings', 'Meetings'], ['approvals', 'Approvals and leave'],
  ['announcements', 'Decisions and announcements'], ['people', 'People joining and placements'],
  ['finance', 'Finance requests'], ['requests', 'Client requests'],
  ['presentations', 'Presentations'], ['chat', 'Chat messages'],
];
type Events = Record<string, { in_app?: boolean; push?: boolean }>;

// Settings card: per-device push switch plus per-kind in-app/push choices.
export default function PushSettings() {
  const [on, setOn] = useState<boolean | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [events, setEvents] = useState<Events>({});
  const [pushAll, setPushAll] = useState(true);

  useEffect(() => {
    let live = true;
    (async () => {
      const sub = await currentSubscription().catch(() => null);
      if (live) setOn(!!sub);
      const { data } = await browserClient().from('notification_preferences').select('push, events').maybeSingle();
      if (live && data) { setPushAll(data.push !== false); setEvents((data.events ?? {}) as Events); }
    })();
    return () => { live = false; };
  }, []);

  const toggle = async () => {
    setBusy(true); setMsg('');
    const r = on ? await disablePush() : await enablePush();
    setMsg(r.message);
    if (r.ok) setOn(!on);
    setBusy(false);
  };

  const savePrefs = async (nextEvents: Events, nextPush: boolean) => {
    setEvents(nextEvents); setPushAll(nextPush);
    const { error } = await browserClient().rpc('set_notification_preferences', { p_push: nextPush, p_events: nextEvents });
    setMsg(error ? 'Could not save: ' + error.message : 'Saved.');
  };
  const setKind = (kind: string, field: 'in_app' | 'push', value: boolean) =>
    savePrefs({ ...events, [kind]: { ...events[kind], [field]: value } }, pushAll);

  if (!pushSupported() && on === null) return null;
  return (
    <div className="gl cd stg notif-settings">
      <h3 style={{ fontSize: 19 }}>Notifications</h3>
      <p className="mut" style={{ fontSize: 13, margin: '6px 0 12px' }}>
        Reach this device even when ADITH is closed. Each device is switched on separately.
        On iPhone, add ADITH to your Home Screen first, then open it from there.
        {!vapidPublicKey() && ' Push is not set up yet on the server.'}
      </p>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <button className="pb pri" onClick={toggle} disabled={busy || on === null} style={{ height: 40 }}>
          {on === null ? 'Checking…' : on ? 'Turn off on this device' : 'Turn on for this device'}
        </button>
        {on && <span className="chip" style={{ color: 'var(--cb)' }}>On for this device</span>}
        {on === false && <span className="chip">Off on this device</span>}
        <TestNotificationButton />
      </div>
      {msg && <p role="status" className="mut" style={{ fontSize: 13, marginTop: 10 }}>{msg}</p>}
      <h4 style={{ fontSize: 15, margin: '20px 0 8px' }}>Tell me about</h4>
      <div style={{ display: 'grid', gap: 4 }}>
        <div className="mut" style={{ display: 'flex', fontSize: 12, padding: '4px 0' }}>
          <span style={{ flex: 1, minWidth: 0 }} /><span style={{ width: 56, flexShrink: 0 }}>In app</span><span style={{ width: 56, flexShrink: 0 }}>Push</span>
        </div>
        {KINDS.map(([kind, label]) => (
          <div key={kind} style={{ display: 'flex', alignItems: 'center', padding: '8px 0', borderTop: '1px solid var(--gb)', fontSize: 14 }}>
            <span style={{ flex: 1, minWidth: 0 }}>{label}</span>
            <input type="checkbox" style={{ width: 18, height: 18, margin: '0 38px 0 0', flexShrink: 0 }} aria-label={`${label} in app`} disabled={kind === 'chat'}
              checked={kind === 'chat' ? false : events[kind]?.in_app !== false}
              onChange={(e) => setKind(kind, 'in_app', e.target.checked)} />
            <input type="checkbox" style={{ width: 18, height: 18, margin: '0 38px 0 0', flexShrink: 0 }} aria-label={`${label} push`} disabled={!pushAll}
              checked={pushAll && events[kind]?.push !== false}
              onChange={(e) => setKind(kind, 'push', e.target.checked)} />
          </div>
        ))}
        <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 14, paddingTop: 12 }}>
          <input type="checkbox" checked={pushAll} onChange={(e) => savePrefs(events, e.target.checked)} />
          Allow push notifications at all
        </label>
      </div>
    </div>
  );
}
