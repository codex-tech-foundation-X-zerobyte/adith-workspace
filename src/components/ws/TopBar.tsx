'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import ThemeButton from './ThemeButton';
import type { NavItem } from './SideNav';

const TITLES: Record<string, string> = {
  site: 'Website',
  people: 'People', messages: 'Inbox', audit: 'Audit log', projects: 'Projects', approvals: 'Approvals', documents: 'Documents', live: 'Live studio', blog: 'Blog',
  marketplace: 'Marketplace', engineering: 'Developer centre', github: 'GitHub organisation', chat: 'Chat', meetings: 'Meetings', calendar: 'Calendar', departments: 'Departments', requests: 'Client requests', clients: 'Client portal', presentations: 'Presentation room', monitor: 'Super monitor', finance: 'Finance', hr: 'Human resources', 'ai-operations': 'AI operations', reports: 'Reports', access: 'Users and access', security: 'Security', integrations: 'Integrations', settings: 'Settings', ai: 'AI connection', notifications: 'Notifications',
};

// Floating pill bar from the design: page title and breadcrumb, "Search or jump to" with the command palette, bell, theme, primary action.
export default function TopBar({ scope, base, jump, newHref, newLabel, bellHref, bellCount }: { scope: string; base: string; jump: NavItem[]; newHref?: string; newLabel?: string; bellHref: string; bellCount: number }) {
  const path = usePathname(), router = useRouter();
  const [open, setOpen] = useState(false), [q, setQ] = useState(''), [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const rest = path.startsWith(base) ? path.slice(base.length).split('/').filter(Boolean) : path.split('/').filter(Boolean).slice(1);
  const title = path.startsWith('/account/ai') ? 'AI connection' : rest.length === 0 ? 'Overview' : TITLES[rest[0]] ?? rest[0].charAt(0).toUpperCase() + rest[0].slice(1);
  const list = useMemo(() => { const n = q.trim().toLowerCase(); return jump.filter((i) => !n || i.label.toLowerCase().includes(n)).slice(0, 8); }, [jump, q]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen((o) => !o); } if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, []);
  useEffect(() => { if (open) { setQ(''); setSel(0); setTimeout(() => input.current?.focus(), 30); } }, [open]);
  const go = (href: string) => { setOpen(false); router.push(href); };

  return (
    <>
      <div className="top gl">
        <div><div style={{ fontSize: 18, letterSpacing: '-.02em' }}>{title}</div><div className="mut" style={{ fontSize: 12 }}>ADITH / {scope}</div></div>
        <div style={{ flex: 1 }} />
        <button className="pb srch" style={{ width: 'min(300px,28%)', justifyContent: 'space-between', height: 42 }} onClick={() => setOpen(true)} aria-label="Search or jump to" aria-haspopup="dialog">
          <span style={{ display: 'flex', gap: 10, alignItems: 'center' }} className="mut"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>Search or jump to</span>
          <span className="chip mut" style={{ borderColor: 'var(--gb)' }}>&#8984;K</span>
        </button>
        <Link href={bellHref} className="ib" aria-label={bellCount > 0 ? `Notifications: ${bellCount} unread` : 'Notifications'}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0" /></svg>
          {bellCount > 0 && <span aria-hidden="true" style={{ position: 'absolute', top: 2, right: 2, minWidth: 17, height: 17, padding: '0 4px', borderRadius: 999, background: 'var(--ac)', color: 'var(--acink)', fontSize: 10, fontWeight: 600, display: 'grid', placeItems: 'center', lineHeight: 1 }}>{bellCount > 99 ? '99+' : bellCount}</span>}
        </Link>
        <ThemeButton />
        {newHref && rest[0] === 'projects' && rest.length === 1 && (<Link href={newHref} className="pb pri"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>{newLabel}</Link>)}
      </div>
      {open && (
        <div className="ov" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div className="gl md" role="dialog" aria-modal="true" aria-label="Search or jump to" style={{ padding: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '6px 14px', borderBottom: '1px solid var(--gb)' }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
              <input ref={input} className="in" style={{ border: 0, background: 'transparent', padding: 0 }} placeholder="Search or jump to..." value={q} aria-label="Search" onChange={(e) => { setQ(e.target.value); setSel(0); }}
                onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, list.length - 1)); } if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); } if (e.key === 'Enter' && list[sel]) go(list[sel].href); }} />
            </div>
            <div style={{ padding: '8px 0 2px' }}>
              {list.length === 0 && <div className="mut" style={{ padding: '14px 16px', fontSize: 14 }}>Nothing matches &ldquo;{q}&rdquo;.</div>}
              {list.map((i, n) => (
                <button key={i.href + i.label} className={`pr${n === sel ? ' on' : ''}`} onMouseEnter={() => setSel(n)} onClick={() => go(i.href)}>
                  {i.dot ? <i className="dot" style={{ background: i.dot }} /> : <span style={{ width: 8 }} />}<span style={{ flex: 1 }}>{i.label}</span>
                  <span className="mono mut" style={{ fontSize: 10 }}>{i.href.startsWith('/c/') && i.href.split('/').length === 3 ? 'Company' : 'Page'}</span>
                </button>))}
            </div>
          </div>
        </div>)}
    </>
  );
}
