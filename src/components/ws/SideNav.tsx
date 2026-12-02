'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { ICON } from '@/lib/icons';

export type NavItem = { href: string; label: string; icon: string; badge?: number; dot?: string; exact?: boolean };
export type NavGroup = { label: string; items: NavItem[]; open?: boolean }; // open:false = collapsed by default, as in the design

// The sidebar list from the design: collapsible mono group headers, icon + optional colour dot + label + count badge.
export default function SideNav({ groups }: { groups: NavGroup[] }) {
  const path = usePathname();
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const isClosed = (g: NavGroup) => closed[g.label] ?? (g.open === false && !g.items.some(active));
  const active = (i: NavItem) => (i.exact ? path === i.href : path === i.href || path.startsWith(i.href + '/'));
  return (
    <nav className="sn" aria-label="Workspace">
      {groups.map((g) => (
        <div key={g.label}>
          <button className="gh mono" onClick={() => setClosed((c) => ({ ...c, [g.label]: !isClosed(g) }))} aria-expanded={!isClosed(g)}>
            <span>{g.label}</span>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ transform: isClosed(g) ? 'rotate(-90deg)' : 'none' }} aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
          </button>
          {!isClosed(g) && (
            <div style={{ display: 'grid', gap: 2 }}>
              {g.items.map((i) => (
                <Link key={i.href + i.label} href={i.href} className={`nv${active(i) ? ' on' : ''}`} aria-current={active(i) ? 'page' : undefined}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICON[i.icon] ?? ICON.overview} /></svg>
                  {i.dot && <i className="dot" style={{ background: i.dot }} />}
                  <span style={{ flex: 1, textAlign: 'left' }}>{i.label}</span>
                  {!!i.badge && <span className="bd">{i.badge > 99 ? '99+' : i.badge}</span>}
                </Link>))}
            </div>)}
        </div>))}
    </nav>
  );
}
