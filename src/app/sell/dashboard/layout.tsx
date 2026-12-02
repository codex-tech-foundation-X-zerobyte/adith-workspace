import Link from 'next/link';
import { redirect } from 'next/navigation';
import ThemeToggle from '@/components/ThemeToggle';
import SellTabs from '@/components/SellTabs';
import { createClient } from '@/lib/supabase/server';

// The seller hub has its own look (from the design): a light-first top bar with pill tabs, no sidebar, nothing from the staff workspace.
export default async function SellerLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { data: vendor } = await supabase.from('vendors').select('display_name, status').eq('user_id', user.id).maybeSingle();
  const initials = (vendor?.display_name ?? user.email ?? 'S').split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w: string) => w[0].toUpperCase()).join('');
  return (
    <div className="sl">
      <header className="bar">
        <div className="bar-in">
          <Link href="/sell/dashboard" className="sbrand">
            <span className="sm"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 9l1-5h16l1 5M4 9v11h16V9M9 20v-6h6v6" /></svg></span>
            ADITH Marketplace
          </Link>
          {vendor?.status === 'approved' && <SellTabs />}
          {vendor?.status !== 'approved' && <div style={{ flex: 1 }} />}
          <ThemeToggle />
          {vendor?.status === 'approved' && <Link href="/sell/dashboard/templates/new" className="btn pri">+ New listing</Link>}
          <span className="avatar" aria-hidden="true">{initials}</span>
          <form action="/auth/signout" method="post"><button className="btn">Sign out</button></form>
        </div>
      </header>
      <main>{children}</main>
    </div>
  );
}
