import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import ThemeToggle from '@/components/ThemeToggle';
import { getAccess } from '@/lib/access';
import { createClient } from '@/lib/supabase/server';

// The client portal: its own simple top bar, nothing from the staff workspace.
export default async function PortalLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const a = await getAccess();
  if (!a) redirect('/login');
  const { data: company } = await (await createClient()).from('companies').select('id, name, accent').eq('slug', slug).maybeSingle();
  if (!company) notFound();
  const isClient = a.clients.some((c) => c.id === company.id);
  if (!isClient && !a.isHq) redirect(a.staff.some((c) => c.id === company.id) ? `/c/${slug}` : '/workspace');
  return (
    <>
      <div className="w">
        <nav className="nav" aria-label="Client portal">
          <span className="logo"><span className="mark" style={{ background: company.accent }} />{company.name}</span>
          <div style={{ flex: 1 }} />
          <ThemeToggle />
          <form action="/auth/signout" method="post"><button className="btn">Sign out</button></form>
        </nav>
      </div>
      <div className="w" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: '4px 0 8px' }}>
        <Link className="btn" href={`/portal/${slug}`}>Overview</Link>
        <Link className="btn" href={`/portal/${slug}/presentations`}>Presentations</Link>
        <Link className="btn" href={`/portal/${slug}/requests`}>Requests</Link>
        <Link className="btn" href={`/portal/${slug}/notifications`}>Notifications</Link>
      </div>
      <main>{children}</main>
    </>
  );
}
