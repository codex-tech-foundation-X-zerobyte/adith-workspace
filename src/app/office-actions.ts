'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { parseRepo, repoSummary } from '@/lib/github';

const s=(f:FormData,k:string,max=4000)=>String(f.get(k)??'').trim().slice(0,max);
const back=(path:string,ok:boolean,msg:string)=>redirect(`${path}?${ok?'saved':'error'}=${encodeURIComponent(msg)}`);
async function user(){const supabase=await createClient();const{data:{user}}=await supabase.auth.getUser();if(!user)redirect('/login');return{supabase,user};}
function refresh(){for(const p of['/hq/office','/hq/tasks','/hq/calendar','/hq/decisions','/hq/settings'])revalidatePath(p);}

export async function createTask(path:string,f:FormData){
 const{supabase,user:u}=await user();const company=s(f,'company_id',80),title=s(f,'title',200);
 if(!company||title.length<1)back(path,false,'Task title and company are required.');
 const{error}=await supabase.from('tasks').insert({company_id:company,project_id:s(f,'project_id',80)||null,department_id:s(f,'department_id',80)||null,title,description:s(f,'description')||null,assignee_id:s(f,'assignee_id',80)||null,due_date:s(f,'due_date',20)||null,priority:['low','normal','high','urgent'].includes(s(f,'priority',20))?s(f,'priority',20):'normal',created_by:u.id});
 refresh();back(path,!error,error?'Could not create task. Check assignment and access.':'Task assigned and documented.');
}
export async function updateTask(path:string,id:string,f:FormData){
 const{supabase}=await user();const status=s(f,'status',20);
 const patch:Record<string,unknown>={};
 if(['todo','doing','done'].includes(status))patch.status=status;
 if(f.has('assignee_id'))patch.assignee_id=s(f,'assignee_id',80)||null;
 if(f.has('due_date'))patch.due_date=s(f,'due_date',20)||null;
 if(f.has('priority'))patch.priority=s(f,'priority',20);
 const{data,error}=await supabase.from('tasks').update(patch).eq('id',id).select('id');
 refresh();back(path,!error&&!!data?.length,error||!data?.length?'Task update refused.':'Task updated.');
}
export async function commentTask(path:string,id:string,f:FormData){
 const{supabase,user:u}=await user();const body=s(f,'body');if(!body)back(path,false,'Write a comment first.');
 // Send the task's real company: a placeholder company_id made the
 // read-only guard refuse HQ users even in their own company (0060).
 const{data:task}=await supabase.from('tasks').select('company_id').eq('id',id).maybeSingle();
 if(!task)back(path,false,'That task could not be found.');
 const{error}=await supabase.from('task_comments').insert({task_id:id,company_id:task!.company_id,author_id:u.id,body});
 refresh();back(path,!error,error?`Comment refused: ${error.message.slice(0,160)}`:'Comment documented.');
}
export async function scheduleEvent(path:string,f:FormData){
 const{supabase,user:u}=await user();const company=s(f,'company_id',80),title=s(f,'title',200),date=s(f,'date',20),time=s(f,'time',10)||'09:00',kind=s(f,'kind',20);
 if(!company||!title||!/^\d{4}-\d{2}-\d{2}$/.test(date))back(path,false,'Company, title and date are required.');
 let error;
 if(kind==='task'){({error}=await supabase.from('tasks').insert({company_id:company,title,due_date:date,assignee_id:s(f,'assignee_id',80)||null,priority:'normal',created_by:u.id}));}
 else{const starts=new Date(`${date}T${time}:00+01:00`);({error}=await supabase.from('meetings').insert({company_id:company,title,agenda:s(f,'agenda')||null,starts_at:starts.toISOString(),duration_min:Math.min(720,Math.max(5,Number(s(f,'duration',10))||30)),location:s(f,'location',300)||null,created_by:u.id}));}
 refresh();back(path,!error,error?'Scheduling refused. Check access.':'Scheduled and documented.');
}
// Official check-in is once per day per company (pay comes from that
// session). After official checkout, coming back online starts Extra
// hours instead: tracked separately, not paid hourly, and the daily
// report is never touched by it. See migration 0066.
export async function setPresence(path:string,f:FormData){
 const{supabase,user:u}=await user();const status=s(f,'status',20);const company=s(f,'company_id',80)||null;const focus=s(f,'focus',300)||null;
 if(!['online','break','busy','offline'].includes(status))back(path,false,'Invalid status.');
 const now=new Date().toISOString();const today=new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Lagos'});
 const{data:openExtra}=await supabase.from('extra_hours_sessions').select('id,company_id').eq('user_id',u.id).is('ended_at',null).maybeSingle();
 if(status==='offline'){
  if(openExtra){const{error}=await supabase.rpc('stop_extra_hours',{p_note:null});refresh();back(path,!error,error?`Stop extra hours refused: ${error.message.slice(0,160)}`:'Extra hours stopped. Official session and daily report unchanged.');}
  const{error}=await supabase.from('office_presence').upsert({user_id:u.id,company_id:company,status,focus:null,checked_in_at:null,checked_out_at:now,extra_hours_started_at:null,last_seen_at:now,updated_at:now});
  refresh();back(path,!error,error?`Presence refused: ${error.message.slice(0,160)}`:'Presence updated.');
 }
 if(openExtra){
  const{error}=await supabase.from('office_presence').update({status,focus:focus??undefined,last_seen_at:now,updated_at:now}).eq('user_id',u.id);
  refresh();back(path,!error,error?`Presence refused: ${error.message.slice(0,160)}`:'Extra hours still running — status updated. Extra hours are not paid hourly.');
 }
 const{data:report}=company?await supabase.from('daily_reports').select('focus,checked_in_at,checked_out_at').eq('user_id',u.id).eq('company_id',company).eq('report_date',today).maybeSingle():{data:null};
 if(report?.checked_out_at){
  const{error}=await supabase.rpc('start_extra_hours',{p_company:company,p_focus:focus});
  if(!error&&status!=='online')await supabase.from('office_presence').update({status,updated_at:now}).eq('user_id',u.id);
  refresh();back(path,!error,error?`Start extra hours refused: ${error.message.slice(0,160)}`:'Extra hours started. Official check-in is once per day, so this is tracked separately and is not paid hourly.');
 }
 const{data:pres}=await supabase.from('office_presence').select('status,checked_in_at,focus').eq('user_id',u.id).maybeSingle();
 const keepIn=pres?.status!=='offline'&&pres?.checked_in_at&&new Date(pres.checked_in_at).toLocaleDateString('en-CA',{timeZone:'Africa/Lagos'})===today?pres.checked_in_at:now;
 const{error}=await supabase.from('office_presence').upsert({user_id:u.id,company_id:company,status,focus:focus??pres?.focus??null,checked_in_at:keepIn,checked_out_at:null,extra_hours_started_at:null,last_seen_at:now,updated_at:now});
 if(!error&&company){await supabase.from('daily_reports').upsert({user_id:u.id,company_id:company,report_date:today,focus:focus??report?.focus??null,checked_in_at:report?.checked_in_at??now,updated_at:now},{onConflict:'user_id,company_id,report_date'});}
 refresh();back(path,!error,error?`Check-in refused: ${error.message.slice(0,160)}`:'Presence updated.');
}
export async function submitDailyReport(path:string,f:FormData){
 const{supabase,user:u}=await user();const company=s(f,'company_id',80)||null;const today=new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Lagos'});const now=new Date().toISOString();
 const{data:openExtra}=await supabase.from('extra_hours_sessions').select('id').eq('user_id',u.id).is('ended_at',null).maybeSingle();
 if(openExtra){
  const{error}=await supabase.rpc('stop_extra_hours',{p_note:s(f,'accomplished',8000)||null});
  refresh();back(path,!error,error?`Stop extra hours refused: ${error.message.slice(0,160)}`:'Extra hours stopped. Your official daily report was not changed.');
 }
 const{data:old}=company?await supabase.from('daily_reports').select('focus,accomplished,unfinished,blockers,tomorrow,checked_in_at,checked_out_at').eq('user_id',u.id).eq('company_id',company).eq('report_date',today).maybeSingle():{data:null};
 const acc=s(f,'accomplished',8000)||null;
 const accomplished=acc&&old?.accomplished&&old.checked_out_at&&!old.accomplished.includes(acc)?`${old.accomplished}\n${acc}`.slice(0,8000):acc??old?.accomplished??null;
 const{error}=await supabase.from('daily_reports').upsert({user_id:u.id,company_id:company,report_date:today,focus:s(f,'focus',1000)||old?.focus||null,accomplished,unfinished:s(f,'unfinished')||old?.unfinished||null,blockers:s(f,'blockers')||old?.blockers||null,tomorrow:s(f,'tomorrow')||old?.tomorrow||null,checked_in_at:old?.checked_in_at??null,checked_out_at:old?.checked_out_at??now,updated_at:now},{onConflict:'user_id,company_id,report_date'});
 if(!error)await supabase.from('office_presence').upsert({user_id:u.id,company_id:company,status:'offline',focus:null,checked_in_at:null,checked_out_at:now,extra_hours_started_at:null,last_seen_at:now,updated_at:now});
 refresh();back(path,!error,error?`Daily report refused: ${error.message.slice(0,160)}`:'Checked out. Daily report documented.');
}
export async function createDecision(path:string,f:FormData){
 const{supabase,user:u}=await user();const{error}=await supabase.from('office_decisions').insert({company_id:s(f,'company_id',80),title:s(f,'title',200),body:s(f,'body',20000),created_by:u.id});
 refresh();back(path,!error,error?'Decision refused. Check access.':'Decision documented.');
}
export async function connectGithubRepo(f:FormData){
 const{supabase,user:u}=await user();const repo=parseRepo(s(f,'repo',300));const company=s(f,'company_id',80)||null;
 if(!repo)back('/hq/settings',false,'Use owner/repository format.');
 const info=await repoSummary(repo!);if(!info.ok)back('/hq/settings',false,'GitHub could not read that repository with the server token.');
 const{error}=await supabase.from('github_repositories').upsert({company_id:company,repo,branch:s(f,'branch',200)||'main',access_level:s(f,'access_level',20)==='write'?'write':'read',connected_by:u.id,last_synced_at:new Date().toISOString()},{onConflict:'company_id,repo'});
 refresh();back('/hq/settings',!error,error?'Repository connection refused. HQ/company admin only.':'GitHub repository connected.');
}
export async function syncGithubRepo(id:string){
 const{supabase}=await user();const{data:row}=await supabase.from('github_repositories').select('repo,branch').eq('id',id).maybeSingle();
 if(!row)back('/hq/settings',false,'Repository not found.');
 const info=await repoSummary(row!.repo);if(!info.ok)back('/hq/settings',false,'GitHub pull/sync failed.');
 const{error}=await supabase.from('github_repositories').update({last_synced_at:new Date().toISOString()}).eq('id',id);
 refresh();back('/hq/settings',!error,error?'Sync recorded failed.':'Pulled latest repository metadata from GitHub.');
}
export async function pushGithubNote(id:string,f:FormData){
 const{supabase,user:u}=await user();
 const{data:row}=await supabase.from('github_repositories').select('repo,branch,access_level,company_id').eq('id',id).maybeSingle();
 if(!row||row.access_level!=='write')back('/hq/settings',false,'This repository is read-only in workspace settings.');
 if(!process.env.GITHUB_TOKEN)back('/hq/settings',false,'Server GITHUB_TOKEN is not set; push cannot run.');
 const path=s(f,'path',300),content=s(f,'content',20000),message=s(f,'message',200)||'docs: update from ADITH workspace';
 if(!/^[A-Za-z0-9._/-]+$/.test(path)||path.includes('..')||path.startsWith('/')||!content)back('/hq/settings',false,'Safe file path and content are required.');
 const api=`https://api.github.com/repos/${row!.repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}`;
 const headers={Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'adith-workspace',Authorization:`Bearer ${process.env.GITHUB_TOKEN}`};
 let sha:string|undefined;const cur=await fetch(`${api}?ref=${encodeURIComponent(row!.branch)}`,{headers,signal:AbortSignal.timeout(10000)}).catch(()=>null);
 if(cur?.ok){const j=await cur.json() as {sha?:string};sha=j.sha;}
 const res=await fetch(api,{method:'PUT',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({message,content:Buffer.from(content).toString('base64'),branch:row!.branch,...(sha?{sha}:{})}),signal:AbortSignal.timeout(15000)}).catch(()=>null);
 if(!res?.ok)back('/hq/settings',false,'GitHub push refused. Token may lack contents write access.');
 const j=await res!.json() as {commit?:{sha?:string}};
 await supabase.from('github_repositories').update({last_synced_at:new Date().toISOString(),last_commit_sha:j.commit?.sha??null}).eq('id',id);
 await supabase.rpc('log_event',{p_action:'github.push',p_target_type:'repository',p_target_id:row!.repo,p_company:row!.company_id,p_meta:{path,by:u.id}});
 refresh();back('/hq/settings',true,'Pushed to GitHub and audit-logged.');
}

export async function deleteDecision(path:string,id:string){
 const{supabase}=await user();if(!/^[0-9a-f-]{36}$/i.test(id))back(path,false,'Decision not found.');
 const{data,error}=await supabase.from('office_decisions').delete().eq('id',id).select('id');
 refresh();back(path,!error&&!!data?.length,error||!data?.length?'Delete refused. Only the writer or a company admin can delete a decision.':'Decision deleted.');
}
export async function deleteTask(path:string,id:string){
 const{supabase}=await user();if(!/^[0-9a-f-]{36}$/i.test(id))back(path,false,'Task not found.');
 const{data,error}=await supabase.from('tasks').delete().eq('id',id).select('id');
 refresh();back(path,!error&&!!data?.length,error||!data?.length?'Task delete refused.':'Task deleted.');
}
