type P = { title?: string; slug?: string; excerpt?: string | null; body?: string; company_id?: string | null };

// Shared by "new post" and "edit post".
export default function PostForm({ action, post, submit, companies = [] }: { action: (f: FormData) => void | Promise<void>; post?: P; submit: string; companies?: { id: string; name: string }[] }) {
  return (
    <form action={action} style={{ maxWidth: 820 }}>
      <label htmlFor="title" className="mut" style={{ fontSize: 13 }}>Title</label>
      <input id="title" name="title" required minLength={3} maxLength={160} defaultValue={post?.title} />
      <label htmlFor="slug" className="mut" style={{ fontSize: 13 }}>Web address ending (made from the title if left empty)</label>
      <input id="slug" name="slug" maxLength={80} defaultValue={post?.slug} placeholder="my-first-post" />
      <label htmlFor="company_id" className="mut" style={{ fontSize: 13 }}>Published for</label>
      <select id="company_id" name="company_id" defaultValue={post?.company_id ?? ''}><option value="">Group</option>{companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <label htmlFor="excerpt" className="mut" style={{ fontSize: 13 }}>Short summary for the list (optional, up to 300 characters)</label>
      <textarea id="excerpt" name="excerpt" rows={2} maxLength={300} defaultValue={post?.excerpt ?? ''} />
      <label htmlFor="body" className="mut" style={{ fontSize: 13 }}>Post (Markdown: ## heading, **bold**, *italic*, - list, [text](https://link))</label>
      <textarea id="body" name="body" rows={18} maxLength={50000} defaultValue={post?.body} style={{ fontFamily: 'ui-monospace, monospace', fontSize: 14 }} />
      <button className="btn pri" type="submit">{submit}</button>
    </form>
  );
}
