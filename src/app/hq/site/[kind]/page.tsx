import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { KINDS } from '@/lib/siteAdmin';
import { PageHead } from '@/components/ws/Bits';

// List of one kind of website content: everything in it, whether it shows on the website, and a way in to change it.
export default async function SiteList({ params, searchParams }: { params: Promise<{ kind: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const [{ kind }, sp] = await Promise.all([params, searchParams]), cfg = KINDS[kind];
  if (!cfg) notFound();
  const order = cfg.table === 'companies' ? 'name' : cfg.table === 'case_studies' ? 'created_at' : 'sort';
  const { data } = await (await createClient()).from(cfg.table).select('*').order(order, { ascending: cfg.table !== 'case_studies' });
  const rows = (data ?? []) as Record<string, unknown>[];
  return (
    <>
      <PageHead title={cfg.title} sub={cfg.sub} right={cfg.fixed ? undefined : <Link className="pb pri" href={`/hq/site/${kind}/new`}>+ Add {cfg.one}</Link>} />
      {sp.saved && <p role="status" style={{ color: 'var(--ac)', padding: '0 8px' }}>Saved. The website is updated.</p>}
      {sp.error && <p role="alert" style={{ color: 'var(--no)', padding: '0 8px' }}>That did not work. Please try again.</p>}
      <div className="gl stg" style={{ padding: '6px 0', overflow: 'hidden' }}>
        {rows.length === 0 && <div className="mut" style={{ padding: '22px' }}>Nothing here yet. Add the first {cfg.one} and it will show on the website once it is published.</div>}
        {rows.map((r, i) => {
          const img = (r.photo_path ?? r.image_path ?? r.public_image) as string | null, shown = cfg.fixed ? !!r.public_description : r.published !== false;
          return (
            <Link key={String(r.id)} href={`/hq/site/${kind}/${r.id}`} className="tr" style={{ gridTemplateColumns: '48px minmax(0,1fr) auto', borderTop: i === 0 ? 0 : undefined }}>
              <span className="av" style={{ width: 40, height: 40, overflow: 'hidden' }}>{img ? <img src={img} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : String(r[cfg.listTitle] ?? '?').slice(0, 1)}</span>
              <span style={{ minWidth: 0 }}><div style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{String(r[cfg.listTitle] ?? '')}</div>{cfg.listSub && r[cfg.listSub] ? <div className="mut" style={{ fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{String(r[cfg.listSub])}</div> : null}</span>
              <span className="chip" style={{ color: shown ? 'var(--ac)' : 'var(--mut)' }}>{cfg.fixed ? (shown ? 'Described' : 'Needs a description') : shown ? 'On the website' : 'Hidden'}</span>
            </Link>);
        })}
      </div>
    </>
  );
}
