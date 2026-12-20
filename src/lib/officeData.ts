import { createClient } from '@/lib/supabase/server';
export type Company={id:string;slug:string;name:string;accent:string};
export type Person={id:string;name:string;company_id:string|null;company_name:string|null;role:string};
export async function officeData(companyId?:string){
 const supabase=await createClient();const{data:{user}}=await supabase.auth.getUser();
 let cq=supabase.from('companies').select('id,slug,name,accent').order('name');if(companyId)cq=cq.eq('id',companyId);
 const[{data:companies},{data:people}]=await Promise.all([cq,supabase.rpc('office_people',{cid:companyId??null})]);
 const ids=(companies??[]).map(c=>c.id);
 const scope=(q:any)=>companyId?q.eq('company_id',companyId):q;
 const[{data:projects},{data:departments},{data:tasks},{data:presence},{data:reports},{data:decisions},{data:comments},{data:notifications}]=await Promise.all([
  scope(supabase.from('projects').select('id,name,company_id,status')).order('name').limit(500),
  scope(supabase.from('departments').select('id,name,company_id')).order('name').limit(500),
  scope(supabase.from('tasks').select('id,title,description,status,priority,assignee_id,due_date,company_id,project_id,department_id,created_at,completed_at')).order('due_date',{ascending:true,nullsFirst:false}).limit(1000),
  supabase.from('office_presence').select('user_id,company_id,status,focus,checked_in_at,last_seen_at').limit(500),
  scope(supabase.from('daily_reports').select('id,user_id,company_id,report_date,focus,accomplished,unfinished,blockers,tomorrow,checked_in_at,checked_out_at')).order('report_date',{ascending:false}).limit(200),
  scope(supabase.from('office_decisions').select('id,company_id,title,body,status,created_by,created_at')).order('created_at',{ascending:false}).limit(200),
  scope(supabase.from('task_comments').select('id,task_id,author_id,body,created_at')).order('created_at',{ascending:false}).limit(500),
  supabase.from('office_notifications').select('id,title,body,href,read_at,created_at').order('created_at',{ascending:false}).limit(50),
 ]);
 return{user,companies:(companies??[]) as Company[],people:(people??[]) as Person[],projects:projects??[],departments:departments??[],tasks:tasks??[],presence:presence??[],reports:reports??[],decisions:decisions??[],comments:comments??[],notifications:notifications??[],companyIds:ids};
}
export const personName=(people:Person[],id:string|null|undefined)=>people.find(p=>p.id===id)?.name??'Unassigned';
export const companyName=(companies:Company[],id:string|null|undefined)=>companies.find(c=>c.id===id)?.name??'ADITH HQ';
