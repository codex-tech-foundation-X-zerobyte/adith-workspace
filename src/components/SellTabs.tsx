'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/sell/dashboard', label: 'Dashboard', exact: true },
  { href: '/sell/dashboard/listings', label: 'Listings', also: '/sell/dashboard/templates' },
  { href: '/sell/dashboard/inquiries', label: 'Messages' },
  { href: '/sell/dashboard/payouts', label: 'Payouts' },
];

// The pill tab bar from the seller hub design.
export default function SellTabs() {
  const p = usePathname();
  return (
    <nav className="tabs" aria-label="Seller hub">
      {TABS.map((t) => {
        const on = t.exact ? p === t.href : p.startsWith(t.href) || (t.also ? p.startsWith(t.also) : false);
        return <Link key={t.href} href={t.href} className={`tab${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined}>{t.label}</Link>;
      })}
    </nav>
  );
}
