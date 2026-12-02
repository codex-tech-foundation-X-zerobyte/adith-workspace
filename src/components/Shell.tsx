import NavLink from './NavLink';
import ThemeToggle from './ThemeToggle';

export type Item = { href: string; label: string; exact?: boolean; soon?: boolean };

// Sidebar layout shared by HQ and company workspaces.
export default function Shell({ title, accent, items, email, children }: { title: string; accent: string; items: Item[]; email?: string | null; children: React.ReactNode }) {
  return (
    <div className="shell">
      <aside className="side" aria-label="Workspace">
        <div className="brand"><span className="mark" style={{ background: accent }} /> {title}</div>
        {items.map((i) => i.soon
          ? <span key={i.label} className="navlink soon">{i.label}</span>
          : <NavLink key={i.href} href={i.href} label={i.label} exact={i.exact} />)}
        <div style={{ flex: 1 }} />
        <div className="mut" style={{ fontSize: 12, padding: '0 10px', overflow: 'hidden', textOverflow: 'ellipsis' }}>{email}</div>
        <div style={{ display: 'flex', gap: 8, padding: '8px 4px' }}>
          <ThemeToggle />
          <form action="/auth/signout" method="post"><button className="btn" style={{ height: 38 }}>Sign out</button></form>
        </div>
      </aside>
      <div className="content">{children}</div>
    </div>
  );
}
