import { notFound } from 'next/navigation';import { createClient } from '@/lib/supabase/server';import { officeData } from '@/lib/officeData';
import { TasksView } from '@/components/ws/OfficeViews';
export default async function Page({params,searchParams}:{params:Promise<{slug:string}>;searchParams:Promise<any>}){
 const{slug}=await params;const{data:c}=await(await createClient()).from('companies').select('id').eq('slug',slug).maybeSingle();if(!c)notFound();
 return <TasksView d={await officeData(c.id)} path={`/c/${slug}/tasks`} sp={await searchParams}/>;
}
