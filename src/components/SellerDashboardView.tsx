import Link from 'next/link';
import Greeting from '@/components/Greeting';
import { when } from '@/lib/names';

export type SellerTemplate = { id: string; title: string; status: string; price_cents: number; review_note: string | null; code_path: string | null };
export type SellerMessage = { id: string; name: string; created_at: string; templates: unknown };
const initials = (n: string) => n.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

// The seller hub dashboard (bento tiles from the design), fed with real data by the page.
export default function SellerDashboardView({ name, templates, inqTotal, recent, spark, error }: {
  name: string; templates: SellerTemplate[]; inqTotal: number; recent: SellerMessage[]; spark: { created_at: string }[]; error?: boolean;
}) {
  const list = templates, by = (s: string) => list.filter((t) => t.status === s);
  const live = by('approved'), review = by('submitted'), changes = by('rejected'), drafts = by('draft');
  const livePct = list.length ? Math.round((live.length / list.length) * 100) : 0;
  const buckets = Array.from({ length: 14 }, (_, i) => (spark).filter((r) => Math.floor((Date.now() - new Date(r.created_at).getTime()) / 86400000) === 13 - i).length);
  const bmax = Math.max(1, ...buckets), week = buckets.slice(7).reduce((a, b) => a + b, 0);
  const maxPrice = Math.max(1, ...list.map((t) => t.price_cents));
  const attention = [
    ...changes.map((t) => ({ k: `c${t.id}`, dot: 'var(--no)', t: `${t.title} needs changes`, p: t.review_note ?? 'Open it to see the notes from the review team.', href: `/sell/dashboard/templates/${t.id}` })),
    ...drafts.filter((t) => !t.code_path).map((t) => ({ k: `d${t.id}`, dot: 'var(--warn)', t: `${t.title} has no code yet`, p: 'Upload the zip so it can be sent for review.', href: `/sell/dashboard/templates/${t.id}` })),
    ...review.map((t) => ({ k: `r${t.id}`, dot: 'var(--ac)', t: `${t.title} is in review`, p: 'The team is checking the template and its code.', href: `/sell/dashboard/templates/${t.id}` })),
  ];
  const tName = (t: unknown) => ((Array.isArray(t) ? t[0] : t) as { title: string } | null)?.title ?? 'a template';
  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 16, marginBottom: 28 }}>
        <div><div className="mono mut"><Greeting /></div><h1 style={{ fontSize: 46, lineHeight: 1.05, marginTop: 10 }}>{name}</h1></div>
        <span className="chip">&#10003; Verified seller</span>
      </div>
      {error && <p role="alert" style={{ color: 'var(--no)' }}>That did not work.</p>}
      <div className="bn">
        <div className="t v" style={{ gridColumn: 'span 5', gridRow: 'span 2', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', minHeight: 360 }}>
          <div>
            <div className="mono" style={{ opacity: 0.8 }}>Live in the store</div>
            <div className="disp" style={{ fontSize: 64, lineHeight: 1, marginTop: 16, letterSpacing: '-.04em' }}>{live.length}</div>
            <div style={{ opacity: 0.8, fontSize: 14, marginTop: 8 }}>{review.length} in review &middot; {drafts.length + changes.length} drafts</div>
          </div>
          {list.length > 0 ? (
            <div aria-label="Template prices" role="img" style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 110, marginTop: 24 }}>
              {list.slice(0, 14).map((t, i) => <div key={t.id} className="vb" style={{ flex: 1, background: 'rgba(255,255,255,.55)', height: `${Math.max(14, Math.round((t.price_cents / maxPrice) * 100))}%`, animationDelay: `${i * 0.05}s` }} />)}
            </div>) : <p style={{ opacity: 0.8, margin: '24px 0 0' }}>Add your first template to see it here.</p>}
        </div>
        <div className="t" style={{ gridColumn: 'span 4' }}>
          <div className="mut" style={{ fontSize: 13 }}>Buyer messages</div>
          <div className="disp big">{inqTotal}</div>
          <div style={{ marginTop: 6, fontSize: 13 }}><span style={{ color: 'var(--ok)' }}>{week} this week</span> <span className="mut">&middot; last 14 days below</span></div>
          <div role="img" aria-label="Messages per day over the last 14 days" style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 46, marginTop: 14 }}>
            {buckets.map((n, i) => <div key={i} className="vb" style={{ flex: 1, height: `${Math.max(8, Math.round((n / bmax) * 100))}%`, background: n ? 'var(--ac)' : 'var(--bd)', animationDelay: `${i * 0.04}s` }} />)}
          </div>
        </div>
        <div className="t y" style={{ gridColumn: 'span 3', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div className="mono">Tip</div>
          <div className="disp" style={{ fontSize: 22, lineHeight: 1.25 }}>Templates with a live demo link get more buyer messages.</div>
          <Link href="/sell/dashboard/listings" style={{ fontSize: 13 }}>Open your listings &rarr;</Link>
        </div>
        <div className="t" style={{ gridColumn: 'span 4' }}>
          <div className="mut" style={{ fontSize: 13 }}>Live share of your listings</div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 }}>
            <div className="disp" style={{ fontSize: 44 }}>{livePct}%</div>
            <svg width="68" height="68" viewBox="0 0 56 56" aria-hidden="true"><circle cx="28" cy="28" r="22" fill="none" style={{ stroke: 'var(--bd)' }} strokeWidth="6" /><circle cx="28" cy="28" r="22" fill="none" style={{ stroke: 'var(--ac)', animation: 'rg 1.2s cubic-bezier(.2,.7,.2,1) both' }} strokeWidth="6" strokeLinecap="round" pathLength="100" strokeDasharray={`${livePct} 100`} transform="rotate(-90 28 28)" /></svg>
          </div>
        </div>
        <div className="t" style={{ gridColumn: 'span 3' }}>
          <div className="mut" style={{ fontSize: 13 }}>Need changes</div>
          <div className="disp big" style={{ color: changes.length ? 'var(--no)' : undefined }}>{changes.length}</div>
          <div className="mut" style={{ marginTop: 6, fontSize: 13 }}>{changes.length ? 'See the review notes' : 'Nothing to fix'}</div>
        </div>
        <div className="t" style={{ gridColumn: 'span 7' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}><h3 style={{ fontSize: 22 }}>Recent messages</h3><Link href="/sell/dashboard/inquiries" className="mut" style={{ fontSize: 13 }}>View all &rarr;</Link></div>
          {recent.length === 0 ? <p className="mut">No messages yet. Buyers write to you from your template pages.</p> : recent.map((m) => (
            <div key={m.id} style={{ display: 'flex', gap: 14, alignItems: 'center', padding: '14px 0', borderTop: '1px solid var(--bd)' }}>
              <span className="avatar" style={{ width: 38, height: 38, fontSize: 12 }}>{initials(m.name)}</span>
              <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 15 }}>{m.name}</div><div className="mut" style={{ fontSize: 13 }}>About {tName(m.templates)}</div></div>
              <span className="mut" style={{ fontSize: 13 }}>{when(m.created_at)}</span>
            </div>))}
        </div>
        <div className="t" style={{ gridColumn: 'span 5' }}>
          <h3 style={{ fontSize: 22, marginBottom: 6 }}>Needs your attention</h3>
          {attention.length === 0 ? <p className="mut">You are all caught up.</p> : attention.slice(0, 5).map((a) => (
            <Link key={a.k} href={a.href} style={{ display: 'flex', gap: 14, alignItems: 'flex-start', padding: '14px 0', borderTop: '1px solid var(--bd)' }}>
              <i style={{ background: a.dot, width: 10, height: 10, borderRadius: '50%', marginTop: 6, flex: 'none' }} />
              <div><div style={{ fontSize: 15 }}>{a.t}</div><div className="mut" style={{ fontSize: 13, marginTop: 3 }}>{a.p}</div></div>
            </Link>))}
        </div>
      </div>
      <div className="t" style={{ marginTop: 32, display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap', padding: '20px 26px' }}>
        <span className="chip">&#10003; Verified seller</span>
        <span className="mut" style={{ fontSize: 14, flex: 1, minWidth: 220 }}>Listings are reviewed by the ADITH marketplace team before they go live. Quality, security and licence checks apply to every seller.</span>
      </div>
    </>
  );}
