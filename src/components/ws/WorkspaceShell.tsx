import Link from 'next/link';
import Logo from '@/components/Logo';
import SideNav, { type NavGroup, type NavItem } from './SideNav';
import TopBar from './TopBar';
import PushBanner from './PushBanner';
import BottomNav from './BottomNav';
import Avatar from './Avatar';

export type ShellUser = { name: string; role: string; avatarUrl?: string | null };
const ACCENTS: Record<string, { ink: string; light: string }> = {
  '#6D9BFF': { ink: '#071326', light: '#2563EB' }, '#4ADE80': { ink: '#04170A', light: '#16A34A' }, '#F87171': { ink: '#1F0707', light: '#DC2626' },
};
// Any colour a company picks in Settings must show. Known colours keep their
// hand-tuned variants; any other hex gets readable ink and light-mode forms
// derived from its brightness, so red to light green (or anything) reflects.
function deriveAccent(hex: string) {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return null;
  const d = hex.toUpperCase();
  if (ACCENTS[d]) return { d, ...ACCENTS[d] };
  const rgb = [1, 3, 5].map((i) => parseInt(d.slice(i, i + 2), 16));
  const lum = (c: number[]) => { const [r, g, b] = c.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const mix = (c: number[], t: number[], k: number) => c.map((v, i) => Math.round(v + (t[i] - v) * k));
  const toHex = (c: number[]) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
  let dark = rgb; while (lum(dark) < 0.09) dark = mix(dark, [255, 255, 255], 0.18);
  let light = rgb; while (lum(light) > 0.22) light = mix(light, [0, 0, 0], 0.18);
  return { d: toHex(dark), ink: lum(dark) > 0.18 ? '#0B0F14' : '#FFFFFF', light: toHex(light) };
}
export type Progress = { label: string; pct: number; sub: string };

// The app frame from the design: floating glass sidebar (logo, groups, progress card, person) and a floating top bar above the page.
export default function WorkspaceShell({ scope, base, groups, user, progress, newHref, newLabel, bellHref, bellCount, accent, children }: {
  scope: string; base: string; groups: NavGroup[]; user: ShellUser; progress: Progress; newHref?: string; newLabel?: string; bellHref: string; bellCount: number; accent?: string; children: React.ReactNode;
}) {
  const acc = accent ? deriveAccent(accent) : null;
  const jump: NavItem[] = groups.flatMap((g) => g.items);
  return (
    <div className="ws" data-acc={acc ? '1' : undefined} style={acc ? ({ '--ac-d': acc.d, '--aci-d': acc.ink, '--ac-l': acc.light } as React.CSSProperties) : undefined}>
      <div className="shell">
        <aside className="side gl" aria-label="Sidebar">
          <Link href="/" style={{ display: 'flex', gap: 12, alignItems: 'center', margin: '0 6px 8px' }} aria-label="ADITH home">
            <Logo size={26} />
            <div><div style={{ fontWeight: 600, letterSpacing: '.06em' }}>ADITH</div><div className="mut" style={{ fontSize: 12 }}>{base === '/hq' ? 'Group workspace' : scope}</div></div>
          </Link>
          <SideNav groups={groups} />
          <div style={{ padding: 14, borderRadius: 18, background: 'var(--tx)', border: '1px solid var(--gb)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}><span className="mut">{progress.label}</span><span>{progress.pct}%</span></div>
            <div className="pg" style={{ margin: '10px 0 8px', height: 7 }}><i style={{ width: `${progress.pct}%` }} /></div>
            <div className="mut" style={{ fontSize: 12 }}>{progress.sub}</div>
          </div>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', margin: '16px 6px 0' }}>
            <Link href="/account" aria-label="Your profile" title="Your profile" style={{ display: 'flex', gap: 12, alignItems: 'center', flex: 1, minWidth: 0, color: 'inherit', textDecoration: 'none' }}>
              <Avatar name={user.name} url={user.avatarUrl} size={38} />
              <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: 'block', fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user.name}</span><span className="mut" style={{ display: 'block', fontSize: 12 }}>{user.role}</span></span>
            </Link>
            <form action="/auth/signout" method="post"><button className="ib" style={{ width: 34, height: 34 }} aria-label="Sign out" title="Sign out"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" /></svg></button></form>
          </div>
        </aside>
        <div className="main">
          <TopBar scope={scope} base={base} jump={jump} newHref={newHref} newLabel={newLabel} bellHref={bellHref} bellCount={bellCount} />
          <div className="vw"><PushBanner />{children}</div>
        </div>
      </div>
      <BottomNav groups={groups} user={user} />
    </div>
  );
}
