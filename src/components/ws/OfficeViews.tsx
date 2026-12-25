import Link from 'next/link';
import { RichText } from '@/components/Markdown';
import { PageHead, StatRow } from './Bits';
import Avatar from './Avatar';
import { createTask, updateTask, commentTask, setPresence, submitDailyReport, createDecision, scheduleEvent, deleteDecision, deleteTask } from '@/app/office-actions';
import ConfirmDelete from './ConfirmDelete';
import { personName, companyName, type Company, type Person } from '@/lib/officeData';
import ReadingModal from './ReadingModal';

type D=Awaited<ReturnType<typeof import('@/lib/officeData').officeData>>;
const grid={display:'grid',gap:12} as const;
const row={display:'flex',gap:10,flexWrap:'wrap',alignItems:'center'} as const;
const statusColor=(s:string)=>s==='online'?'#22C55E':s==='break'||s==='busy'?'#EAB308':'#EF4444';
const statusLabel=(s:string)=>s==='online'?'Online':s==='break'?'On break':s==='busy'?'Busy':'Offline';
function Notice({sp}:{sp:{saved?:string;error?:string}}){return <>{sp.saved&&<p role="status" style={{color:'var(--cb)',margin:'0 8px 14px'}}>{sp.saved}</p>}{sp.error&&<p role="alert" style={{color:'var(--no)',margin:'0 8px 14px'}}>{sp.error}</p>}</>}
function CompanySelect({companies,name='company_id'}:{companies:Company[];name?:string}){return <select name={name} required aria-label="Company" style={{width:'100%'}}>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>}
function PeopleSelect({people,required=false}:{people:Person[];required?:boolean}){const seen=new Map<string,Person>();people.forEach(p=>{if(!seen.has(p.id))seen.set(p.id,p)});return <select name="assignee_id" required={required} aria-label="Assignee" style={{width:'100%'}}><option value="">Unassigned</option>{[...seen.values()].map(p=><option key={p.id} value={p.id}>{p.name}{p.company_name?` · ${p.company_name}`:' · HQ'}</option>)}</select>}

export function OfficeView({d,path,sp}:{d:D;path:string;sp:{saved?:string;error?:string;reportsPage?:string;extraPage?:string}}){
 const pres=new Map(d.presence.map((p:any)=>[p.user_id,p]));
 const seen=new Map<string,Person>();d.people.forEach(p=>{if(!seen.has(p.id)||p.company_id)seen.set(p.id,p)});
 const people=[...seen.values()];
 const online=people.filter(p=>pres.get(p.id)?.status==='online').length;
 const breakCount=people.filter(p=>['break','busy'].includes(pres.get(p.id)?.status)).length;
 const today=new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Lagos'});
 const reportsToday=d.reports.filter((r:any)=>r.report_date===today);
 const deptName=(id:string|null)=>d.departments.find((x:any)=>x.id===id)?.name;
 const time=(iso:string|null)=>iso?new Date(iso).toLocaleTimeString('en-NG',{timeZone:'Africa/Lagos',hour:'2-digit',minute:'2-digit'}):'';
 const deptHref=path.startsWith('/c/')?path.replace('/office','/department'):null;
 const dur=(a:string,b:string|null)=>{const m=Math.max(0,Math.round(((b?new Date(b).getTime():Date.now())-new Date(a).getTime())/60000));return m<60?`${m}m`:`${Math.floor(m/60)}h ${String(m%60).padStart(2,'0')}m`;};
 const myPres:any=d.user?pres.get(d.user.id):null;
 const myExtra=(d.extraHours as any[]).find((x:any)=>x.user_id===d.user?.id&&!x.ended_at);
 const myReportToday=d.reports.find((r:any)=>r.user_id===d.user?.id&&r.report_date===today);
 const officialDone=!!myReportToday?.checked_out_at;
 const extraFor=(r:any)=>(d.extraHours as any[]).filter((x:any)=>x.user_id===r.user_id&&x.company_id===r.company_id&&x.report_date===r.report_date);
 const PAGE=10;
 const reportsPages=Math.max(1,Math.ceil(d.reports.length/PAGE));
 const reportsPage=Math.min(reportsPages,Math.max(1,parseInt(sp.reportsPage??'1',10)||1));
 const extraPages=Math.max(1,Math.ceil((d.extraHours as any[]).length/PAGE));
 const extraPage=Math.min(extraPages,Math.max(1,parseInt(sp.extraPage??'1',10)||1));
 const pageHref=(key:string,page:number)=>{const q=new URLSearchParams();if(reportsPage>1)q.set('reportsPage',String(reportsPage));if(extraPage>1)q.set('extraPage',String(extraPage));if(page>1)q.set(key,String(page));else q.delete(key);const x=q.toString();return x?`${path}?${x}`:path;};
 const pager=(key:string,page:number,pages:number,total:number,label:string)=>pages>1?<nav className="tsk-pages" aria-label={`${label} pages`} style={{marginTop:14}}>
  {page>1?<Link className="pb" href={pageHref(key,page-1)} style={{textDecoration:'none'}}>← Previous</Link>:<span className="pb" aria-disabled="true" style={{opacity:.4}}>← Previous</span>}
  <span className="mut" style={{fontSize:13}}>Page {page} of {pages} · {total} {label.toLowerCase()}</span>
  {page<pages?<Link className="pb" href={pageHref(key,page+1)} style={{textDecoration:'none'}}>Next →</Link>:<span className="pb" aria-disabled="true" style={{opacity:.4}}>Next →</span>}
 </nav>:null;
 return <><PageHead title="Office floor" sub="Official check-in is once per day and pay comes from that session. Working again after checkout is Extra hours: tracked separately, not paid hourly. The three founders do not check in."/>
 <Notice sp={sp}/><StatRow stats={[{label:'People',value:people.length},{label:'Online now',value:online,color:'#22C55E'},{label:'Break / busy',value:breakCount,color:'#EAB308'},{label:'Reports today',value:reportsToday.length}]}/>
 <div className="g2 stg" style={{alignItems:'start'}}>
  <div className="gl cd" style={grid}>
   <h3 style={{fontSize:20}}>Department check-in</h3>
   {d.founder
    ? <p className="mut" style={{lineHeight:1.6,margin:0}}>You are a founder — no department check-in for you. Below is every department&rsquo;s presence and planned stay.</p>
    : <><p className="mut" style={{lineHeight:1.6,margin:0}}>Check in from your department office, with your planned stay from time to time. Presence here is grouped by department.</p>
      {deptHref&&<Link href={deptHref} className="pb pri" style={{textDecoration:'none',justifySelf:'start'}}>Open my department office</Link>}</>}
   {myExtra
    ? <form action={setPresence.bind(null,path)} style={grid}>
       <span className="mono mut">Extra hours running since {time(myExtra.started_at)} · {dur(myExtra.started_at,null)} so far</span>
       <p className="mut" style={{lineHeight:1.6,margin:0}}>This is not an official check-in and is not paid hourly. It is tracked separately for a possible bonus or award. Your official session and daily report stay untouched.</p>
       <input type="hidden" name="company_id" value={myExtra.company_id}/>
       <div style={row}><button className="pb pri" name="status" value="offline">Stop extra hours</button><button className="pb" name="status" value="busy">Busy</button><button className="pb" name="status" value="break">On break</button></div>
      </form>
    : officialDone
    ? <form action={setPresence.bind(null,path)} style={grid}>
       <span className="mono mut">Official session done for today{myReportToday?.checked_in_at?` · ${time(myReportToday.checked_in_at)} – ${time(myReportToday.checked_out_at)}`:''}</span>
       <p className="mut" style={{lineHeight:1.6,margin:0}}>Official check-in is once per day. Working again now is <b>Extra hours</b> — not paid hourly, tracked separately for a possible bonus or award.</p>
       <CompanySelect companies={d.companies}/>
       <input name="focus" maxLength={300} placeholder="What are you working on in extra hours?" aria-label="Extra hours focus"/>
       <div style={row}><button className="pb pri" name="status" value="online">Start extra hours</button></div>
      </form>
    : <form action={setPresence.bind(null,path)} style={grid}>
       <span className="mono mut">Quick status (no department)</span><CompanySelect companies={d.companies}/>
       <input name="focus" maxLength={300} placeholder="What are you working on today?" aria-label="Today focus"/>
       <div style={row}><button className="pb" name="status" value="online">Online</button><button className="pb" name="status" value="busy">Busy</button><button className="pb" name="status" value="break">On break</button><button className="pb" name="status" value="offline">Offline</button></div>
      </form>}
  </div>
  {myExtra
   ? <div className="gl cd" style={grid}>
      <h3 style={{fontSize:20}}>Daily report already saved</h3>
      <p className="mut" style={{lineHeight:1.6,margin:0}}>Your official check-out and daily report are done for today and will not be changed by extra hours. Stop extra hours from the card beside this one when you finish; add a note there through your department office if needed.</p>
     </div>
   : <form action={submitDailyReport.bind(null,path)} className="gl cd" style={grid}>
   <h3 style={{fontSize:20}}>Check out + daily report</h3><CompanySelect companies={d.companies}/>
   <textarea name="accomplished" rows={3} placeholder="What did you accomplish today? One item per line (- item)." aria-label="Accomplished"/>
   <textarea name="unfinished" rows={2} placeholder="What is unfinished?" aria-label="Unfinished"/>
   <textarea name="blockers" rows={2} placeholder="Blockers" aria-label="Blockers"/>
   <textarea name="tomorrow" rows={2} placeholder="Tomorrow plan" aria-label="Tomorrow"/>
   <button className="pb pri">Submit report and check out</button>
  </form>}
 </div>
 <div className="gl cd stg"><h3 style={{fontSize:20,marginBottom:6}}>Presence by department</h3>
  <p className="mut" style={{fontSize:13,margin:'0 0 16px'}}>Who is in which department office, and until when. Founders are exempt from check-in.</p>
  {(()=>{const groups=new Map<string,Person[]>();
   people.forEach(p=>{const pr:any=pres.get(p.id);const key=pr?.department_id&&pr.status!=='offline'?(deptName(pr.department_id)??'Department'):'Not checked in';
    groups.set(key,[...(groups.get(key)??[]),p])});
   const ordered=[...groups.entries()].sort((x,y)=>x[0]==='Not checked in'?1:y[0]==='Not checked in'?-1:x[0].localeCompare(y[0]));
   return ordered.map(([dept,members])=><div key={dept} style={{marginBottom:18}}>
    <div className="mono mut" style={{marginBottom:10}}>{dept} · {members.length}</div>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(240px,100%),1fr))',gap:12}}>
    {members.map(p=>{const pr:any=pres.get(p.id);const st=pr?.status??'offline';const open=d.tasks.filter((t:any)=>t.assignee_id===p.id&&t.status!=='done').length;
     const founder=(d.deptPresence as any[]).find((x:any)=>x.user_id===p.id)?.is_founder;
     return <div key={p.id+p.company_id} style={{border:`2px solid ${statusColor(st)}`,borderRadius:18,padding:16,background:'var(--gh)',minWidth:0}}>
     <div style={row}><Avatar name={p.name} url={p.avatarUrl} size={42} presence={st} /><div style={{flex:1,minWidth:0}}><b style={{display:'block',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{p.name}</b><span className="mut" style={{fontSize:12}}>{p.company_name??'ADITH HQ'} · {p.role.replaceAll('_',' ')}{founder?' · founder, exempt':''}</span></div><span className="chip" style={{color:pr?.extra_hours_started_at?'var(--warn)':statusColor(st)}}>{pr?.extra_hours_started_at?'Extra hours':statusLabel(st)}</span></div>
     {pr?.focus?<div className="mut" style={{fontSize:13,lineHeight:1.5}}><RichText text={pr.focus}/></div>:<p className="mut" style={{fontSize:13,lineHeight:1.5}}>No focus written yet.</p>}
     <div className="mut" style={{fontSize:12}}>{open} open task{open===1?'':'s'}
      {pr?.extra_hours_started_at&&st!=='offline'?` · extra hours since ${time(pr.extra_hours_started_at)} · not paid hourly`
       :pr?.planned_from&&pr?.planned_until&&st!=='offline'?` · staying ${time(pr.planned_from)} – ${time(pr.planned_until)}`
       :pr?.checked_in_at&&st!=='offline'?` · checked in ${time(pr.checked_in_at)}`:''}</div>
    </div>})}
    </div></div>)})()}
  {people.length===0&&<p className="mut">No staff found yet. Add people in Users and access.</p>}
  </div>
 <div className="gl cd stg"><h3 style={{fontSize:20,marginBottom:14}}>Daily reports</h3><div style={grid}>
  {d.reports.slice((reportsPage-1)*PAGE,reportsPage*PAGE).map((r:any)=>{const meta=`${companyName(d.companies,r.company_id)}${r.department_id?` · ${deptName(r.department_id)??'Department'}`:''} · ${r.report_date}${r.planned_from&&r.planned_until?` · planned ${time(r.planned_from)} – ${time(r.planned_until)}`:''}${r.checked_in_at?` · official ${time(r.checked_in_at)}${r.checked_out_at?` – ${time(r.checked_out_at)}`:''}`:''}${r.checked_out_at?' · checked out':''}`;
   const sections=[['Focus',r.focus],['Done',r.accomplished],['Unfinished',r.unfinished],['Blockers',r.blockers],['Tomorrow',r.tomorrow]].filter(([,v]:any)=>v);
   const preview=String(r.accomplished||r.focus||r.tomorrow||'').replace(/\s+/g,' ').trim();
   return <article key={r.id} style={{borderTop:'1px solid var(--gb)',paddingTop:12}}>
    <ReadingModal compact label="Read report" title={`${personName(d.people,r.user_id)} — daily report`} meta={meta} body={sections.map(([k,v]:any)=>`## ${k}\n${v}`).join('\n\n')||'No report text.'}/>
    <div style={{...row,gap:7,marginTop:7}}>
     {r.checked_in_at&&<span className="chip" style={{color:'var(--cb)'}}>Check-in · {time(r.checked_in_at)}</span>}
     {r.checked_out_at?<span className="chip" style={{color:'var(--no)'}}>Check-out · {time(r.checked_out_at)}</span>:r.checked_in_at&&<span className="chip" style={{color:'var(--warn)'}}>Not checked out yet</span>}
    </div>
    <p className="mut" style={{fontSize:12,margin:'6px 0 0'}}>{meta}</p>
    {preview&&<p className="mut tsk-clamp" style={{fontSize:13.5,lineHeight:1.55,margin:'6px 0 0'}}>{preview}</p>}
   {extraFor(r).length>0&&<p className="mut" style={{fontSize:12.5,margin:'6px 0 0'}}>Extra hours (not paid hourly): {extraFor(r).map((x:any)=>`${time(x.started_at)} – ${x.ended_at?time(x.ended_at):'now'} (${dur(x.started_at,x.ended_at)})`).join(' · ')}</p>}
   </article>})}
  {d.reports.length===0&&<p className="mut">No daily reports yet.</p>}</div>{pager('reportsPage',reportsPage,reportsPages,d.reports.length,'Daily reports')}</div>
  <div className="gl cd stg"><h3 style={{fontSize:20,marginBottom:6}}>Extra hours</h3>
  <p className="mut" style={{fontSize:13,margin:'0 0 14px'}}>Work after official checkout. Not an official check-in, not paid hourly, and excluded from official paid hours — tracked separately for a possible bonus or award.</p>
  <div style={grid}>
  {(d.extraHours as any[]).slice((extraPage-1)*PAGE,extraPage*PAGE).map((x:any)=><div key={x.id} style={{display:'flex',gap:12,flexWrap:'wrap',alignItems:'center',borderTop:'1px solid var(--gb)',paddingTop:10,fontSize:13.5}}>
    <b>{personName(d.people,x.user_id)}</b>
    <span className="chip" style={{color:'var(--warn)'}}>Extra hours</span>
    <span className="mut">{companyName(d.companies,x.company_id)}{x.department_id?` · ${deptName(x.department_id)??'Department'}`:''} · {x.report_date} · {time(x.started_at)} – {x.ended_at?time(x.ended_at):'running'} · {dur(x.started_at,x.ended_at)}</span>
    {x.focus&&<span className="mut">{x.focus}</span>}
   </div>)}
  {(d.extraHours as any[]).length===0&&<p className="mut" style={{margin:0}}>No extra hours recorded yet.</p>}
  </div>{pager('extraPage',extraPage,extraPages,(d.extraHours as any[]).length,'Extra hours')}</div>
 </>;
}

export function TasksView({d,path,sp}:{d:D;path:string;sp:{saved?:string;error?:string;q?:string;view?:string;group?:string;company?:string;owner?:string;priority?:string;page?:string}}){
 const today=new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Lagos'});
 const open=d.tasks.filter((t:any)=>t.status!=='done'),overdue=open.filter((t:any)=>t.due_date&&t.due_date<today);
 const seen=new Map<string,Person>();d.people.forEach(p=>{if(!seen.has(p.id))seen.set(p.id,p)});
 const workload=[...seen.values()].map(p=>({p,open:open.filter((t:any)=>t.assignee_id===p.id).length,over:overdue.filter((t:any)=>t.assignee_id===p.id).length,done:d.tasks.filter((t:any)=>t.assignee_id===p.id&&t.status==='done').length})).sort((a,b)=>b.open-a.open||b.over-a.over);
 const views=[['open','Open',open.length],['mine','Mine',open.filter((t:any)=>t.assignee_id===d.user?.id).length],['overdue','Overdue',overdue.length],['todo','To do',d.tasks.filter((t:any)=>t.status==='todo').length],['doing','Doing',d.tasks.filter((t:any)=>t.status==='doing').length],['done','Done',d.tasks.filter((t:any)=>t.status==='done').length],['all','All',d.tasks.length]] as const;
 const view=views.some(v=>v[0]===sp.view)?sp.view!:'open';
 const groups=[['status','Status'],['due','Due date'],['owner','Owner'],['company','Company'],['project','Project'],['priority','Priority']] as const;
 const group=groups.some(g=>g[0]===sp.group)?sp.group!:'status';
 const q=(sp.q??'').trim().toLowerCase();
 const projName=(id:string|null)=>d.projects.find((p:any)=>p.id===id)?.name;
 const deptName=(id:string|null)=>d.departments.find((x:any)=>x.id===id)?.name;
 const inView=(t:any)=>view==='all'?true:view==='open'?t.status!=='done':view==='mine'?t.assignee_id===d.user?.id&&t.status!=='done':view==='overdue'?t.status!=='done'&&t.due_date&&t.due_date<today:t.status===view;
 const filtered=d.tasks.filter((t:any)=>inView(t)
  &&(!sp.company||t.company_id===sp.company)
  &&(!sp.owner||(sp.owner==='none'?!t.assignee_id:t.assignee_id===sp.owner))
  &&(!sp.priority||t.priority===sp.priority)
  &&(!q||[t.title,t.description,personName(d.people,t.assignee_id),companyName(d.companies,t.company_id),projName(t.project_id),deptName(t.department_id),t.priority,t.status].filter(Boolean).join(' ').toLowerCase().includes(q)))
  .sort((a:any,b:any)=>{const ao=a.status!=='done'&&a.due_date&&a.due_date<today?0:1,bo=b.status!=='done'&&b.due_date&&b.due_date<today?0:1;
   if(ao!==bo)return ao-bo;
   const ad=a.due_date??'9999',bd=b.due_date??'9999';if(ad!==bd)return ad<bd?-1:1;
   const pw:any={urgent:0,high:1,normal:2,low:3};return (pw[a.priority]??2)-(pw[b.priority]??2);});
 const PAGE=20,pages=Math.max(1,Math.ceil(filtered.length/PAGE));
 const page=Math.min(pages,Math.max(1,parseInt(sp.page??'1',10)||1));
 const slice=filtered.slice((page-1)*PAGE,page*PAGE);
 const href=(patch:Record<string,string|undefined>)=>{const p=new URLSearchParams();
  const cur:Record<string,string|undefined>={q:sp.q||undefined,view:view==='open'?undefined:view,group:group==='status'?undefined:group,company:sp.company||undefined,owner:sp.owner||undefined,priority:sp.priority||undefined,page:page>1?String(page):undefined,...patch};
  Object.entries(cur).forEach(([k,v])=>{if(v)p.set(k,v)});const s=p.toString();return s?`${path}?${s}`:path;};
 const activeFilters=[q&&`“${sp.q!.trim()}”`,sp.company&&companyName(d.companies,sp.company),sp.owner&&(sp.owner==='none'?'Unassigned':personName(d.people,sp.owner)),sp.priority&&`${sp.priority} priority`].filter(Boolean) as string[];
 const weekEnd=new Date(today+'T12:00:00');weekEnd.setDate(weekEnd.getDate()+7);
 const weekStr=weekEnd.toLocaleDateString('en-CA');
 const bucket=(t:any):[string,string]=>{
  if(group==='company')return[t.company_id??'hq',companyName(d.companies,t.company_id)];
  if(group==='owner')return[t.assignee_id??'none',personName(d.people,t.assignee_id)];
  if(group==='project')return[t.project_id??'none',projName(t.project_id)??'No project'];
  if(group==='priority')return[t.priority,`${t.priority[0].toUpperCase()}${t.priority.slice(1)} priority`];
  if(group==='due'){if(t.status==='done')return['done','Done'];
   if(!t.due_date)return['nodate','No due date'];
   if(t.due_date<today)return['overdue','Overdue'];
   if(t.due_date===today)return['today','Due today'];
   if(t.due_date<=weekStr)return['week','Due this week'];
   return['later','Later'];}
  return[t.status,t.status==='todo'?'To do':t.status==='doing'?'Doing':'Done'];};
 const order:any={todo:0,doing:1,done:2,overdue:0,today:1,week:2,later:3,nodate:4,urgent:0,high:1,normal:2,low:3,none:99};
 const groupTotals=new Map<string,number>();filtered.forEach((t:any)=>{const k=bucket(t)[0];groupTotals.set(k,(groupTotals.get(k)??0)+1)});
 const grouped=new Map<string,{label:string;tasks:any[]}>();
 slice.forEach((t:any)=>{const[k,label]=bucket(t);if(!grouped.has(k))grouped.set(k,{label,tasks:[]});grouped.get(k)!.tasks.push(t)});
 const orderedGroups=[...grouped.entries()].sort((a,b)=>((order[a[0]]??50)-(order[b[0]]??50))||a[1].label.localeCompare(b[1].label));
 const dueLabel=(t:any)=>{if(!t.due_date)return null;
  const nice=new Date(t.due_date+'T12:00:00').toLocaleDateString('en-NG',{day:'numeric',month:'short'});
  if(t.status==='done')return`Due ${nice}`;
  if(t.due_date<today)return`Overdue · ${nice}`;
  if(t.due_date===today)return'Due today';
  const tm=new Date(today+'T12:00:00');tm.setDate(tm.getDate()+1);
  if(t.due_date===tm.toLocaleDateString('en-CA'))return'Due tomorrow';
  return`Due ${nice}`;};
 const taskCard=(t:any)=>{const comments=d.comments.filter((c:any)=>c.task_id===t.id);
  const owner=[...seen.values()].find(p=>p.id===t.assignee_id);
  return <article key={t.id} className="tsk-card">
   <div style={row}><b style={{flex:1,minWidth:180,fontSize:15,lineHeight:1.4}}>{t.title}</b>
    <span className="chip" style={{color:t.priority==='urgent'||t.priority==='high'?'var(--no)':'var(--mut)'}}>{t.priority}</span>
    {group!=='status'&&<span className="chip" style={{color:t.status==='done'?'var(--cb)':'var(--mut)'}}>{t.status==='todo'?'to do':t.status}</span>}
    {dueLabel(t)&&<span className="chip" style={{color:t.due_date<today&&t.status!=='done'?'var(--no)':t.due_date===today&&t.status!=='done'?'var(--warn)':'var(--mut)'}}>{dueLabel(t)}</span>}</div>
   <div style={{...row,gap:7,marginTop:8}}>
    {owner&&<Avatar name={owner.name} url={owner.avatarUrl} size={22}/>}
    <span className="mut" style={{fontSize:12.5}}>{personName(d.people,t.assignee_id)} · {companyName(d.companies,t.company_id)}{projName(t.project_id)?` · ${projName(t.project_id)}`:''}{deptName(t.department_id)?` · ${deptName(t.department_id)}`:''}{comments.length?` · ${comments.length} update${comments.length===1?'':'s'}`:''}</span></div>
   {t.description&&<p className="mut tsk-clamp" style={{fontSize:13.5,lineHeight:1.55,margin:'8px 0 0'}}>{t.description}</p>}
   <details className="tsk-open"><summary>Open task</summary>
    <div style={{...grid,gap:10,paddingTop:12}}>
     {t.description&&<div style={{fontSize:14,lineHeight:1.65}}><RichText text={t.description}/></div>}
     <form action={updateTask.bind(null,path,t.id)} style={row}>
      <select name="status" defaultValue={t.status} aria-label="Status"><option value="todo">To do</option><option value="doing">Doing</option><option value="done">Done</option></select>
      <input name="due_date" type="date" defaultValue={t.due_date??''} aria-label="Due date" style={{width:170}}/>
      <button className="pb">Update</button></form>
     {comments.slice(0,5).reverse().map((c:any)=><div key={c.id} className="mut" style={{fontSize:13}}><b style={{color:'var(--ink)'}}>{personName(d.people,c.author_id)}:</b><RichText text={c.body}/></div>)}
     <form action={commentTask.bind(null,path,t.id)} style={row}><input name="body" required placeholder="Add documented update" aria-label="Comment" style={{flex:1,minWidth:180}}/><button className="pb">Comment</button></form>
     <ConfirmDelete action={deleteTask.bind(null,path,t.id)} what={`task “${t.title}”`}/>
    </div></details>
  </article>;};
 return <div className="tsk-wrap"><PageHead title="Tasks and workload" sub="Open work first, grouped and searchable. Done work stays behind its tab, so this page stays short however many tasks pile up."/>
 <Notice sp={sp}/><StatRow stats={[{label:'Open tasks',value:open.length},{label:'Overdue',value:overdue.length,color:overdue.length?'var(--no)':undefined},{label:'Doing',value:d.tasks.filter((t:any)=>t.status==='doing').length},{label:'Done',value:d.tasks.filter((t:any)=>t.status==='done').length}]}/>
 <div className="gl tsk-bar">
  <form method="get" action={path} className="tsk-search">
   {view!=='open'&&<input type="hidden" name="view" value={view}/>}
   {group!=='status'&&<input type="hidden" name="group" value={group}/>}
   {sp.company&&<input type="hidden" name="company" value={sp.company}/>}
   {sp.owner&&<input type="hidden" name="owner" value={sp.owner}/>}
   {sp.priority&&<input type="hidden" name="priority" value={sp.priority}/>}
   <input name="q" defaultValue={sp.q??''} placeholder="Search tasks, owners, projects…" aria-label="Search tasks" style={{flex:1,minWidth:0}}/>
   <button className="pb pri">Search</button>
   {(q||activeFilters.length>0)&&<Link className="pb" href={href({q:undefined,company:undefined,owner:undefined,priority:undefined,page:undefined})} style={{textDecoration:'none'}}>Clear</Link>}
  </form>
  <nav className="tsk-tabs" aria-label="Task views">
   {views.map(([v,label,count])=><Link key={v} href={href({view:v==='open'?undefined:v,page:undefined})} className={`pill2${view===v?' on':''}`} style={{textDecoration:'none'}}>{label} <b style={{opacity:.65,fontWeight:500}}>{count}</b></Link>)}
  </nav>
  <details className="tsk-filters" open={!!(sp.company||sp.owner||sp.priority||group!=='status')}>
   <summary>Group &amp; filter{group!=='status'?` · by ${groups.find(g=>g[0]===group)?.[1].toLowerCase()}`:''}{activeFilters.length?` · ${activeFilters.join(' · ')}`:''}</summary>
   <form method="get" action={path} className="tsk-filtergrid">
    {view!=='open'&&<input type="hidden" name="view" value={view}/>}
    {sp.q&&<input type="hidden" name="q" value={sp.q}/>}
    <label>Group by<select name="group" defaultValue={group}>{groups.map(([g,label])=><option key={g} value={g}>{label}</option>)}</select></label>
    <label>Company<select name="company" defaultValue={sp.company??''}><option value="">All companies</option>{d.companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <label>Owner<select name="owner" defaultValue={sp.owner??''}><option value="">Everyone</option><option value="none">Unassigned</option>{[...seen.values()].map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
    <label>Priority<select name="priority" defaultValue={sp.priority??''}><option value="">Any priority</option><option value="urgent">Urgent</option><option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option></select></label>
    <button className="pb pri" style={{alignSelf:'end'}}>Apply</button>
   </form>
  </details>
 </div>
 <details className="gl cd tsk-fold">
  <summary><span><b style={{fontSize:17}}>Assign task</b> <span className="mut" style={{fontSize:13}}>— owner, company, priority, deadline</span></span><span className="chip">New</span></summary>
  <form action={createTask.bind(null,path)} style={{...grid,paddingTop:16}}>
   <input name="title" required maxLength={200} placeholder="Task title" aria-label="Task title"/>
   <textarea name="description" rows={2} placeholder="Full instruction / deliverable — list items one per line, e.g. - first, - second" aria-label="Description"/>
   <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(200px,100%),1fr))',gap:10}}>
    <CompanySelect companies={d.companies}/><PeopleSelect people={d.people}/>
    <select name="project_id" aria-label="Project" style={{width:'100%'}}><option value="">No project</option>{d.projects.map((p:any)=><option key={p.id} value={p.id}>{p.name} · {companyName(d.companies,p.company_id)}</option>)}</select>
    <select name="department_id" aria-label="Department" style={{width:'100%'}}><option value="">No department</option>{d.departments.map((x:any)=><option key={x.id} value={x.id}>{x.name} · {companyName(d.companies,x.company_id)}</option>)}</select>
    <select name="priority" aria-label="Priority" style={{width:'100%'}}><option value="normal">Normal priority</option><option value="low">Low</option><option value="high">High</option><option value="urgent">Urgent</option></select>
    <input name="due_date" type="date" aria-label="Due date"/>
   </div><button className="pb pri" style={{justifySelf:'start'}}>Create and assign</button>
  </form>
 </details>
 <details className="gl cd tsk-fold">
  <summary><span><b style={{fontSize:17}}>Workload</b> <span className="mut" style={{fontSize:13}}>— {workload.length} people{workload[0]&&workload[0].open?`, heaviest: ${workload[0].p.name} (${workload[0].open} open)`:''}</span></span><span className="chip">{open.length} open</span></summary>
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(280px,100%),1fr))',gap:'14px 28px',paddingTop:16}}>
   {workload.map(({p,open:o,over,done})=><div key={p.id} style={{display:'grid',gridTemplateColumns:'minmax(0,1fr) auto',gap:12,alignItems:'center'}}><div style={{minWidth:0}}><b style={{fontSize:14}}>{p.name}</b><div className="pg" style={{marginTop:7}}><i style={{width:`${Math.min(100,o*12)}%`,background:over?'var(--no)':undefined}}/></div></div><span className="mut" style={{fontSize:12}}>{o} open · {over} overdue · {done} done</span></div>)}
   {workload.length===0&&<p className="mut" style={{margin:0}}>No staff yet.</p>}
  </div>
 </details>
 {d.notifications.length>0&&<details className="gl cd tsk-fold">
  <summary><span><b style={{fontSize:17}}>Notifications</b></span><span className="chip">{d.notifications.length}</span></summary>
  <div style={{paddingTop:8}}>{d.notifications.slice(0,5).map((n:any)=><div key={n.id} className="mut" style={{fontSize:13,marginTop:8}}><b style={{color:'var(--ink)'}}>{n.title}</b>{n.body&&<RichText text={n.body}/>}</div>)}</div>
 </details>}
 <p className="mut" style={{fontSize:13,margin:'2px 8px 0'}} role="status">
  {filtered.length===0?'No tasks match.':`Showing ${(page-1)*PAGE+1}–${Math.min(page*PAGE,filtered.length)} of ${filtered.length} ${view==='all'?'tasks':views.find(v=>v[0]===view)?.[1].toLowerCase()+' tasks'}, grouped by ${groups.find(g=>g[0]===group)?.[1].toLowerCase()}. Overdue first, then earliest due.`}
 </p>
 {orderedGroups.map(([key,g])=><details key={key} className="gl cd tsk-group" open={!(key==='done'&&view==='all'&&!q)}>
  <summary><span style={{fontSize:18}}>{g.label}</span><span className="chip" style={{color:key==='overdue'?'var(--no)':key==='done'?'var(--cb)':'var(--mut)'}}>{groupTotals.get(key)??g.tasks.length}</span></summary>
  <div style={{...grid,gap:10,paddingTop:14}}>{g.tasks.map(taskCard)}</div>
 </details>)}
 {filtered.length===0&&<div className="gl cd" style={{textAlign:'center',padding:'36px 22px'}}>
  <b style={{fontSize:17}}>Nothing here</b>
  <p className="mut" style={{fontSize:14,lineHeight:1.6}}>{activeFilters.length?`No tasks match ${activeFilters.join(' · ')} in this view.`:'No tasks in this view yet.'}</p>
  {(q||activeFilters.length>0)&&<Link className="pb" href={path} style={{textDecoration:'none'}}>Clear search and filters</Link>}
 </div>}
 {pages>1&&<nav className="tsk-pages" aria-label="Task pages">
  {page>1?<Link className="pb" href={href({page:page-1>1?String(page-1):undefined})} style={{textDecoration:'none'}}>← Previous</Link>:<span className="pb" aria-disabled="true" style={{opacity:.4}}>← Previous</span>}
  <span className="mut" style={{fontSize:13}}>Page {page} of {pages}</span>
  {page<pages?<Link className="pb" href={href({page:String(page+1)})} style={{textDecoration:'none'}}>Next →</Link>:<span className="pb" aria-disabled="true" style={{opacity:.4}}>Next →</span>}
 </nav>}
 </div>;
}

export function DecisionsView({d,path,sp}:{d:D;path:string;sp:{saved?:string;error?:string}}){
 return <><PageHead title="Decisions and documentation" sub="Voice-note decisions become written records here, searchable by the team." right={<Link className="pb" href={path.replace('/decisions','/documents')}>Files and documents</Link>}/>
 <Notice sp={sp}/>
 <form action={createDecision.bind(null,path)} className="gl cd stg" style={grid}><h3 style={{fontSize:20}}>Document a decision</h3>
 <CompanySelect companies={d.companies}/><input name="title" required maxLength={200} placeholder="Decision title" aria-label="Title"/>
 <textarea name="body" required rows={6} placeholder="What was decided, why, who owns it, deadline, and what happens next. List items one per line (- item)." aria-label="Decision body"/>
 <button className="pb pri" style={{justifySelf:'start'}}>Save decision</button></form>
 <div style={grid} className="stg">{d.decisions.map((x:any)=><article key={x.id} className="gl cd"><div style={row}><ReadingModal title={x.title} status={x.status} meta={`${companyName(d.companies,x.company_id)} · ${personName(d.people,x.created_by)} · ${new Date(x.created_at).toLocaleString('en-NG',{timeZone:'Africa/Lagos'})}`} body={x.body}/><span className="chip">{x.status}</span></div>
 <p className="mut" style={{fontSize:12}}>{companyName(d.companies,x.company_id)} · {personName(d.people,x.created_by)} · {new Date(x.created_at).toLocaleString('en-NG',{timeZone:'Africa/Lagos'})}</p>
 <div className="mut" style={{lineHeight:1.6,fontSize:14,display:'-webkit-box',WebkitLineClamp:2,WebkitBoxOrient:'vertical',overflow:'hidden',whiteSpace:'pre-wrap'}}>{x.body}</div><ConfirmDelete action={deleteDecision.bind(null,path,x.id)} what={`decision “${x.title}”`}/></article>)}
 {d.decisions.length===0&&<div className="gl cd mut">No decisions documented yet.</div>}</div></>;
}

export function ScheduleForm({d,path,day}:{d:D;path:string;day:string}){
 return <form action={scheduleEvent.bind(null,path)} className="gl cd stg" style={grid}><h3 style={{fontSize:20}}>Add schedule</h3>
 <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(190px,100%),1fr))',gap:10}}>
 <input name="title" required maxLength={200} placeholder="Meeting or deadline title" aria-label="Title"/>
 <CompanySelect companies={d.companies}/>
 <select name="kind" aria-label="Type" style={{width:'100%'}}><option value="meeting">Meeting</option><option value="task">Task deadline</option></select>
 <input name="date" type="date" required defaultValue={day} aria-label="Date"/>
 <input name="time" type="time" defaultValue="09:00" aria-label="Time"/>
 <input name="duration" type="number" min="5" max="720" defaultValue="30" aria-label="Duration minutes"/>
 <PeopleSelect people={d.people}/>
 <input name="location" placeholder="Location / meeting link" aria-label="Location"/>
 </div><textarea name="agenda" rows={2} placeholder="Agenda / instruction" aria-label="Agenda"/>
 <button className="pb pri" style={{justifySelf:'start'}}>Add to calendar</button></form>;
}
