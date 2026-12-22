'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Logo from '@/components/Logo';
import ThemeToggle from '@/components/ThemeToggle';
import { navLinks } from '@/lib/site';
import { useLiveStatus } from '@/components/useLiveStatus';

// Public top navigation. Desktop keeps the inline links; on phones the links
// move into a clean pull-down sheet instead of a cramped sideways scroll row.
export default function SiteNav() {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const { live } = useLiveStatus({ live: false, videoId: null, title: null });
  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open ]);
  return (
    <div className="w">
      <nav className="nav" aria-label="Main">
        <Link className="logo" href="/"><Logo size={22} />ADITH</Link>
        <div className="links">{navLinks.map(([l, h]) => (<Link key={h} href={h} aria-current={path === h ? 'page' : undefined}>{l}</Link>))}
          <Link href="/live" className={live ? 'nav-live' : undefined} aria-current={path === '/live' ? 'page' : undefined}>{live ? <><span className="live-dot" aria-hidden="true" />Live now</> : 'Live'}</Link></div>
        <div style={{ flex: 1 }} />
        <ThemeToggle />
        <Link className="btn" href="/login">Sign in</Link>
        <Link className="btn pri enter-ws" href="/workspace">Enter workspace</Link>
        <button type="button" className="ib mnav-btn" aria-expanded={open} aria-controls="site-menu" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen((v) => !v)}>
          <span className={`mnav-ico${open ? ' x' : ''}`} aria-hidden="true"><i /><i /></span>
        </button>
      </nav>
      {open && (
        <div className="mnav-sheet" id="site-menu">
          {navLinks.map(([l, h]) => (
            <Link key={h} href={h} className={path === h ? 'on' : undefined} aria-current={path === h ? 'page' : undefined}>
              <span>{l}</span><span aria-hidden="true">→</span>
            </Link>
          ))}
          <Link href="/live" className={path === '/live' ? 'on' : undefined} aria-current={path === '/live' ? 'page' : undefined}><span>{live ? '● Live now' : 'Live'}</span><span aria-hidden="true">→</span></Link>
          <Link href="/login"><span>Sign in</span><span aria-hidden="true">→</span></Link>
          <Link href="/workspace" className="mnav-cta"><span>Enter workspace</span><span aria-hidden="true">→</span></Link>
          <Link href="/contact"><span>Contact us</span><span aria-hidden="true">→</span></Link>
        </div>
      )}
    </div>
  );
}
