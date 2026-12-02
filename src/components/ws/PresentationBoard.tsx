import Link from 'next/link';
import type { ReactNode } from 'react';
import { PageHead } from './Bits';
import { when } from '@/lib/names';
import type { SessionRow } from '@/lib/presentationData';

// Board of live and recent sessions (design view 14, before joining a room). Everyone allowed to see a session can join it.
export default function PresentationBoard({ base, sessions, children, empty }: { base: string; sessions: SessionRow[]; children?: ReactNode; empty: string }) {
  const live = sessions.filter((s) => s.status === 'live'), past = sessions.filter((s) => s.status !== 'live').slice(0, 8);
  return (
    <>
      <PageHead title="Presentation room" sub="Present slides, dashboards, a browser or a console live to your teams." />
      <div className="stg" style={{ display: 'grid', gap: 16 }}>
        <div className="gl cd"><div className="mono mut" style={{ marginBottom: 14 }}>Live now</div>
          {live.length === 0 && <div className="mut" style={{ fontSize: 14 }}>{empty}</div>}
          <div className="g3">{live.map((s) => (
            <Link key={s.id} href={`${base}/${s.id}`} className="gl cd" style={{ textDecoration: 'none', color: 'inherit', display: 'grid', gap: 8 }}>
              <span className="chip" style={{ color: 'var(--no)', justifySelf: 'start' }}>● Live</span>
              <div style={{ fontSize: 18 }}>{s.title}</div>
              <div className="mut" style={{ fontSize: 13 }}>{s.presenter} · {s.company} · started {when(s.startedAt)}</div>
              <span className="pb pri" style={{ justifySelf: 'start' }}>Join</span>
            </Link>))}</div>
        </div>
        {past.length > 0 && <div className="gl cd"><div className="mono mut" style={{ marginBottom: 10 }}>Recent</div>
          {past.map((s) => <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderTop: '1px solid var(--gb)', fontSize: 14 }}><span>{s.title}<span className="mut" style={{ fontSize: 12 }}> · {s.presenter} · {s.company}</span></span><span className="mut" style={{ fontSize: 12 }}>ended {s.endedAt ? when(s.endedAt) : ''}</span></div>)}</div>}
        {children}
      </div>
    </>
  );
}
