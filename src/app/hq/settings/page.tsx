import { createClient } from '@/lib/supabase/server';
import { PageHead } from '@/components/ws/Bits';
import { setAccent } from './actions';
import { connectGithubRepo, syncGithubRepo, pushGithubNote } from '@/app/office-actions';
import PushSettings from '@/components/ws/PushSettings';

// Settings (design view 24): company colours and a full data export. Workspace name, language and audit retention have nowhere to be stored yet, so they are not shown.
export default async function Settings({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const sp = await searchParams, supabase=await createClient(), { data: cos } = await supabase.from('companies').select('id, name, slug, accent').order('name'); const {data:repos}=await supabase.from('github_repositories').select('id,company_id,repo,branch,access_level,last_synced_at,last_commit_sha').order('created_at',{ascending:false});
  return (
    <>
      <PageHead title="Settings" sub="Notifications, company colours, GitHub repositories and your data." right={<a className="pb pri" href="/hq/settings/export">Export workspace data</a>} />
      {sp.saved && <p role="status" style={{ color: 'var(--ac)', margin: '0 8px' }}>{sp.saved==='1'?'Colour saved.':sp.saved}</p>}{sp.error && <p role="alert" style={{ color: 'var(--no)', margin: '0 8px' }}>{sp.error==='1'?'That did not work. Check access.':sp.error}</p>}
      <div id="notifications" style={{ scrollMarginTop: 90 }}><PushSettings /></div>
      <div className="g3 stg">
        {(cos ?? []).map((c) => (
          <form key={c.id} action={setAccent.bind(null, c.id)} className="gl cd" style={{ display: 'grid', gap: 14 }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}><i className="dot" style={{ background: c.accent, width: 14, height: 14 }} /><h3 style={{ fontSize: 20 }}>{c.name}</h3></div>
            <label className="mono mut" htmlFor={`a-${c.id}`}>Accent colour</label>
            <div style={{ display: 'flex', gap: 10 }}><input id={`a-${c.id}`} name="accent" type="color" defaultValue={c.accent} style={{ width: 56, height: 40, padding: 2 }} /><button className="pb" type="submit">Save</button></div>
          </form>))}
      </div>
      <div className="gl cd stg" style={{display:'grid',gap:14}}><div><div className="mono mut">GitHub integration</div><h3 style={{fontSize:22,marginTop:8}}>Repositories</h3><p className="mut" style={{fontSize:14,lineHeight:1.6}}>Connect a repository the server token can read. Pull/sync refreshes metadata. Push writes one documented file through GitHub Contents API, only for write-enabled repos, and is audit-logged. Token stays server-side in GITHUB_TOKEN; never paste it here.</p><p className="mut" style={{fontSize:12}}>Server token: {process.env.GITHUB_TOKEN?'set':'not set'}</p></div>
<form action={connectGithubRepo} style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(200px,100%),1fr))',gap:10}}>
<select name="company_id" aria-label="Company" style={{width:'100%'}}><option value="">ADITH HQ</option>{(cos??[]).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
<input name="repo" required placeholder="owner/repository" aria-label="Repository"/>
<input name="branch" defaultValue="main" aria-label="Branch"/>
<select name="access_level" aria-label="Access" style={{width:'100%'}}><option value="read">Read / pull only</option><option value="write">Read + push</option></select>
<button className="pb pri">Connect repository</button></form>
{(repos??[]).map(r=><div key={r.id} style={{borderTop:'1px solid var(--gb)',paddingTop:14,display:'grid',gap:10}}><div style={{display:'flex',gap:10,flexWrap:'wrap',alignItems:'center'}}><b style={{flex:1,minWidth:180,overflowWrap:'anywhere'}}>{r.repo}</b><span className="chip">{r.branch}</span><span className="chip">{r.access_level}</span><span className="mut" style={{fontSize:12}}>{r.last_synced_at?`Synced ${new Date(r.last_synced_at).toLocaleString('en-NG',{timeZone:'Africa/Lagos'})}`:'Not synced'}</span><form action={syncGithubRepo.bind(null,r.id)}><button className="pb">Pull / sync</button></form></div>
{r.access_level==='write'&&<form action={pushGithubNote.bind(null,r.id)} style={{display:'grid',gap:8}}><input name="path" required placeholder="docs/workspace-note.md" aria-label="File path"/><textarea name="content" required rows={4} placeholder="File content to push" aria-label="Content"/><input name="message" placeholder="Commit message" aria-label="Commit message"/><button className="pb" style={{justifySelf:'start'}}>Push file to GitHub</button></form>}
</div>)}
{(repos??[]).length===0&&<p className="mut">No repositories connected yet.</p>}</div>
<div className="gl cd stg"><div className="mono mut">Your data</div><p className="mut" style={{ fontSize: 14, lineHeight: 1.6, margin: '10px 0 0' }}>Export downloads a JSON file with companies, departments, people and roles, projects, tasks, meetings and document details that you can see. File contents are not included. Asking for deletion goes through your own administrator, because the data lives in your Supabase project.</p></div>
    </>
  );
}
