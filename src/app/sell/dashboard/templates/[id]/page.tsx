import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import TemplateForm from '@/components/TemplateForm';
import { STATUS_LABEL } from '@/lib/market';
import { deleteTemplate, saveTemplate, submitForReview, uploadCode } from '../../actions';

export default async function EditTemplate({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; saved?: string; submitted?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { data: t } = await (await createClient()).from('templates').select('id, title, summary, description, category, demo_url, price_cents, extended_price_cents, rights_confirmed, status, code_path, review_note, slug').eq('id', id).maybeSingle();
  if (!t) notFound();
  const editable = t.status === 'draft' || t.status === 'rejected';
  return (
    <>
      <p><Link href="/sell/dashboard/listings" className="mut">&larr; Listings</Link></p>
      <h1 style={{ fontSize: 46 }}>{t.title}</h1>
      <p><span className="tag">{STATUS_LABEL[t.status]}</span> {t.status === 'approved' && <Link href={`/marketplace/${t.slug}`} className="btn" style={{ marginLeft: 8 }}>View in store</Link>}</p>
      {t.review_note && <div className="card" role="status" style={{ maxWidth: 720, margin: '12px 0' }}><div className="mut" style={{ fontSize: 13 }}>Note from the review team</div>{t.review_note}</div>}
      {sp.saved && <p role="status" style={{ color: 'var(--ac)' }}>Saved.</p>}
      {sp.submitted && <p role="status" style={{ color: 'var(--ac)' }}>Sent for review. We will look at the template and its code.</p>}
      {sp.error && <p role="alert" style={{ color: 'var(--no)' }}>{sp.error === 'zip' ? 'Upload a .zip file up to 25 MB.' : sp.error === 'nocode' ? 'Upload the code before sending for review.' : 'That did not work. Check the fields.'}</p>}
      {!editable && <p className="mut">This template is {t.status === 'submitted' ? 'being reviewed' : 'live'} and cannot be edited right now.</p>}
      <TemplateForm action={saveTemplate.bind(null, id)} t={t} submit="Save changes" disabled={!editable} />
      <h2 style={{ fontSize: 22, marginTop: 36 }}>Code</h2>
      <p className="mut" style={{ maxWidth: 620 }}>A .zip of the full template. Only you and the review team can see it. It is checked before the template goes live.</p>
      <p>{t.code_path ? <span className="tag" style={{ color: 'var(--ac)', borderColor: 'var(--ac)' }}>Code uploaded</span> : <span className="tag">No code yet</span>}</p>
      {editable && (
        <form action={uploadCode.bind(null, id)} className="row2" style={{ maxWidth: 560, marginBottom: 24 }}>
          <div><label htmlFor="code" className="mut" style={{ fontSize: 13 }}>{t.code_path ? 'Replace the zip' : 'Upload a zip'}</label><input id="code" name="code" type="file" accept=".zip,application/zip" required style={{ marginBottom: 0, height: 'auto', padding: 10 }} /></div>
          <button className="btn" type="submit">Upload</button>
        </form>)}
      {editable && (
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <form action={submitForReview.bind(null, id)}><button className="btn pri" type="submit">Send for review</button></form>
          <form action={deleteTemplate.bind(null, id)}><button className="btn" type="submit">Delete template</button></form>
        </div>)}
    </>
  );
}
