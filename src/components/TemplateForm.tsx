import { CATEGORIES } from '@/lib/market';

type T = { title?: string; summary?: string; description?: string | null; category?: string; demo_url?: string | null; price_cents?: number };

export default function TemplateForm({ action, t, submit, disabled }: { action: (f: FormData) => void | Promise<void>; t?: T; submit: string; disabled?: boolean }) {
  return (
    <form action={action} style={{ maxWidth: 720 }}>
      <fieldset disabled={disabled} style={{ border: 0, padding: 0, margin: 0 }}>
        <label htmlFor="title" className="mut" style={{ fontSize: 13 }}>Title</label><input id="title" name="title" required minLength={3} maxLength={120} defaultValue={t?.title} />
        <label htmlFor="summary" className="mut" style={{ fontSize: 13 }}>One-line summary (10 to 300 characters)</label><textarea id="summary" name="summary" required rows={2} minLength={10} maxLength={300} defaultValue={t?.summary} />
        <div className="row2" style={{ marginBottom: 16 }}>
          <div><label htmlFor="category" className="mut" style={{ fontSize: 13 }}>Type</label><select id="category" name="category" defaultValue={t?.category ?? 'website'} style={{ width: '100%' }}>{Object.entries(CATEGORIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
          <div><label htmlFor="price" className="mut" style={{ fontSize: 13 }}>Price in US dollars (0 for free)</label><input id="price" name="price" type="number" min={0} max={100000} step="0.01" defaultValue={t?.price_cents != null ? t.price_cents / 100 : 0} style={{ marginBottom: 0 }} /></div>
        </div>
        <label htmlFor="demo" className="mut" style={{ fontSize: 13 }}>Live demo address (optional, https)</label><input id="demo" name="demo" type="url" placeholder="https://" defaultValue={t?.demo_url ?? ''} />
        <label htmlFor="description" className="mut" style={{ fontSize: 13 }}>Full description (Markdown, optional)</label><textarea id="description" name="description" rows={10} maxLength={10000} defaultValue={t?.description ?? ''} />
        {!disabled && <button className="btn pri" type="submit">{submit}</button>}
      </fieldset>
    </form>
  );
}
