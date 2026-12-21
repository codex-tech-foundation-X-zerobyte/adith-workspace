'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ICON } from '@/lib/icons';
import Avatar from './Avatar';
import type { NavGroup, NavItem } from './SideNav';

// Phone navigation: no sidebar below 860px. A bar at the bottom with the four things people reach for most, and a Menu sheet with everything else
// (and the person's name and sign out, which live in the sidebar on larger screens).
const PRIMARY = ['Overview', 'Office', 'Tasks', 'Chat', 'Calendar', 'Meetings', 'Projects', 'Inbox', 'Approvals'];
const Ico = ({ name }: { name: string }) => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICON[name] ?? ICON.overview} /></svg>;

export default function BottomNav({ groups, user }: { groups: NavGroup[]; user: { name: string; role: string; avatarUrl?: string | null } }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const close = useRef<HTMLButtonElement>(null);
  const all = groups.flatMap((g) => g.items);
  const active = (i: NavItem) => (i.exact ? path === i.href : path === i.href || path.startsWith(i.href + '/'));
  const main = PRIMARY.map((l) => all.find((i) => i.label === l)).filter((i): i is NavItem => !!i).slice(0, 4);
  const moreBadge = all.filter((i) => !main.includes(i)).reduce((n, i) => n + (i.badge ?? 0), 0);

  useEffect(() => { setOpen(false); }, [path]);                       // going somewhere closes the menu
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', esc); document.body.style.overflow = 'hidden'; close.current?.focus();
    return () => { document.removeEventListener('keydown', esc); document.body.style.overflow = ''; };
  }, [open]);

  return (
    <>
      <nav className="mbn" aria-label="Main">
        {main.map((i) => (
          <Link key={i.href} href={i.href} className={active(i) ? 'on' : ''} aria-current={active(i) ? 'page' : undefined}>
            <Ico name={i.icon} /><span>{i.label}</span>{!!i.badge && <b className="bd" aria-label={`${i.badge} new`}>{i.badge > 99 ? '99+' : i.badge}</b>}
          </Link>))}
        <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg><span>Menu</span>{moreBadge > 0 && <b className="bd" aria-label={`${moreBadge} new`}>{moreBadge > 99 ? '99+' : moreBadge}</b>}
        </button>
      </nav>
      {open && (
        <div className="msheet" role="dialog" aria-modal="true" aria-label="Menu"><div aria-hidden="true" style={{width:44,height:5,borderRadius:99,background:"var(--bh)",margin:"0 auto 14px"}} />
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <Link href="/account" onClick={() => setOpen(false)} style={{ display: 'flex', gap: 12, alignItems: 'center', minWidth: 0, color: 'inherit', textDecoration: 'none' }}><Avatar name={user.name} url={user.avatarUrl} size={40} />
              <div style={{ minWidth: 0 }}><div style={{ fontSize: 15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user.name}</div><div className="mut" style={{ fontSize: 12 }}>{user.role} · tap to edit profile</div></div></Link>
            <button ref={close} type="button" className="pb" style={{ height: 44 }} onClick={() => setOpen(false)}>Close</button>
          </div>
          {groups.map((g) => (
            <section key={g.label} aria-label={g.label}>
              <div className="mono mut" style={{ margin: '18px 4px 6px' }}>{g.label}</div>
              <div style={{ display: 'grid', gap: 2 }}>
                {g.items.map((i) => (
                  <Link key={i.href + i.label} href={i.href} className={`nv${active(i) ? ' on' : ''}`} style={{ minHeight: 48, fontSize: 16 }} aria-current={active(i) ? 'page' : undefined}>
                    <Ico name={i.icon} />{i.dot && <i className="dot" style={{ background: i.dot }} />}<span style={{ flex: 1, textAlign: 'left' }}>{i.label}</span>{!!i.badge && <span className="bd">{i.badge > 99 ? '99+' : i.badge}</span>}
                  </Link>))}
              </div>
            </section>))}
          <form action="/auth/signout" method="post" style={{ marginTop: 24 }}><button className="pb" style={{ width: '100%', height: 48 }} type="submit">Sign out</button></form>
        </div>)}
    </>
  );
}
