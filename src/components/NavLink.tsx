'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export default function NavLink({ href, label, exact }: { href: string; label: string; exact?: boolean }) {
  const p = usePathname();
  const on = exact ? p === href : p === href || p.startsWith(href + '/');
  return <Link href={href} className={`navlink${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined}>{label}</Link>;
}
