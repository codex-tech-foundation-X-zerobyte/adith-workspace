import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import Markdown from '@/components/Markdown';
import { CATEGORIES, STATUS_LABEL, price } from '@/lib/market';
import { reviewTemplate } from '../../actions';

export default async function ReviewTemplate({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { data: t } = await (await createClient()).from('templates').select('id, title, summary, description, category, price_cents, demo_url, code_path, status, review_note, vendors(display_name, website)').eq('id', id).maybeSingle();
  if (!t) notFound();
  const v = (Array.isArray(t.vendors) ? t.vendors[0] : t.vendors) as { display_name: string; website: string | null } | null;
  return (
    <>
      <p><Link href="/hq/marketplace" className="mut">&larr; Marketplace</Link></p>
      <h1 style={{ fontSize: 34 }}>{t.title}</h1>
      <p className="mut">{CATEGORIES[t.category]} · {price(t.price_cents)} · by {v?.display_name} · <span className="tag">{STATUS_LABEL[t.status]}</span></p>
      <p style={{ maxWidth: 680 }}>{t.summary}</p>
      <p style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        {t.demo_url && <a className="btn" href={t.demo_url} target="_blank" rel="noopener noreferrer">Open demo</a>}
        {t.code_path ? <a className="btn" href={`/hq/marketplace/code/${t.id}`}>Download code (zip)</a> : <span className="tag">No code uploaded</span>}
      </p>
      <div className="card" style={{ maxWidth: 720 }}>
        <strong style={{ fontWeight: 500 }}>Before approving</strong>
        <ul className="mut" style={{ margin: '8px 0 0', paddingLeft: 20, lineHeight: 1.7 }}>
          <li>Open the code in a safe environment, not on a machine with company access.</li>
          <li>Look for hidden network calls, tracking, obfuscated code and bundled secrets.</li>
          <li>Check licences of included libraries and that the demo matches the code.</li>
        </ul>
      </div>
      {t.description && <article style={{ marginTop: 24, maxWidth: 720 }}><Markdown source={t.description} /></article>}
      {sp.error && <p role="alert" style={{ color: 'var(--no)' }}>That did not work. The template may have changed status.</p>}
      {(t.status === 'submitted' || t.status === 'approved') && (
        <form style={{ maxWidth: 720, marginTop: 28 }}>
          <label htmlFor="note" className="mut" style={{ fontSize: 13 }}>Note to the seller (shown to them; say what to change if you reject)</label>
          <textarea id="note" name="note" rows={3} maxLength={1000} />
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {t.status === 'submitted' && <button className="btn pri" formAction={reviewTemplate.bind(null, id, 'approved')}>Approve and publish</button>}
            {t.status === 'submitted' && <button className="btn" formAction={reviewTemplate.bind(null, id, 'rejected')}>Send back</button>}
            {t.status === 'approved' && <button className="btn" formAction={reviewTemplate.bind(null, id, 'delisted')}>Remove from store</button>}
          </div>
        </form>)}
    </>
  );
}
