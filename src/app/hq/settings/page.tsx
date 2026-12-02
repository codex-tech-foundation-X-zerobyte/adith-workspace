import { createClient } from '@/lib/supabase/server';
import { PageHead } from '@/components/ws/Bits';
import { setAccent } from './actions';

// Settings (design view 24): company colours and a full data export. Workspace name, language and audit retention have nowhere to be stored yet, so they are not shown.
export default async function Settings({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const sp = await searchParams, { data: cos } = await (await createClient()).from('companies').select('id, name, slug, accent').order('name');
  return (
    <>
      <PageHead title="Settings" sub="Company colours and your data." right={<a className="pb pri" href="/hq/settings/export">Export workspace data</a>} />
      {sp.saved && <p role="status" style={{ color: 'var(--ac)', margin: '0 8px' }}>Colour saved.</p>}{sp.error && <p role="alert" style={{ color: 'var(--no)', margin: '0 8px' }}>That did not work. Use a colour like #3DD6C3 and check your access.</p>}
      <div className="g3 stg">
        {(cos ?? []).map((c) => (
          <form key={c.id} action={setAccent.bind(null, c.id)} className="gl cd" style={{ display: 'grid', gap: 14 }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}><i className="dot" style={{ background: c.accent, width: 14, height: 14 }} /><h3 style={{ fontSize: 20 }}>{c.name}</h3></div>
            <label className="mono mut" htmlFor={`a-${c.id}`}>Accent colour</label>
            <div style={{ display: 'flex', gap: 10 }}><input id={`a-${c.id}`} name="accent" type="color" defaultValue={c.accent} style={{ width: 56, height: 40, padding: 2 }} /><button className="pb" type="submit">Save</button></div>
          </form>))}
      </div>
      <div className="gl cd stg"><div className="mono mut">Your data</div><p className="mut" style={{ fontSize: 14, lineHeight: 1.6, margin: '10px 0 0' }}>Export downloads a JSON file with companies, departments, people and roles, projects, tasks, meetings and document details that you can see. File contents are not included. Asking for deletion goes through your own administrator, because the data lives in your Supabase project.</p></div>
    </>
  );
}
