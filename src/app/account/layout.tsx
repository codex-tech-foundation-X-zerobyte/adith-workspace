import type { Metadata } from 'next';
// Private surface (team office / account): never indexable.
export const metadata: Metadata = { robots: { index: false, follow: false } };
import Link from 'next/link';
import Logo from '@/components/Logo';
import { redirect } from 'next/navigation';
import ThemeToggle from '@/components/ThemeToggle';
import { getAccess } from '@/lib/access';

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const a = await getAccess();
  if (!a) redirect('/login');
  return (
    <>
      <div className="w">
        <nav className="nav" aria-label="Account">
          <Link href="/workspace" className="logo"><Logo size={22} />ADITH</Link>
          <div className="links"><Link href="/account">Your profile</Link><Link href="/account/ai">AI and MCP</Link><Link href="/workspace">Back to workspace</Link></div>
          <div style={{ flex: 1 }} /><ThemeToggle />
          <form action="/auth/signout" method="post"><button className="btn">Sign out</button></form>
        </nav>
      </div>
      <main style={{ maxWidth: 860 }}>{children}</main>
    </>
  );
}
