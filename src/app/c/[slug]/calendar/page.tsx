import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { calendarEvents, monthOf } from '@/lib/calendarData';
import CalendarView from '@/components/ws/CalendarView';
import { officeData } from '@/lib/officeData';
import { ScheduleForm } from '@/components/ws/OfficeViews';

export default async function CompanyCalendar({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ m?: string; d?: string; saved?:string; error?:string }> }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const supabase = await createClient();
  const { data: company } = await supabase.from('companies').select('id, name, accent').eq('slug', slug).maybeSingle();
  if (!company) notFound();
  const ym = monthOf(sp.m), events = await calendarEvents(ym, company.id);
  const d=await officeData(company.id); const day=sp.d&&/^\d{4}-\d{2}-\d{2}$/.test(sp.d)?sp.d:new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Lagos'});
  return <>{sp.saved&&<p role="status" style={{color:'var(--cb)',margin:'0 8px'}}>{sp.saved}</p>}{sp.error&&<p role="alert" style={{color:'var(--no)',margin:'0 8px'}}>{sp.error}</p>}<CalendarView ym={ym} day={sp.d} events={events} base={`/c/${slug}/calendar`} scopeLabel={company.name} legend={[{ name: company.name, accent: company.accent }]} /><ScheduleForm d={d} path={`/c/${slug}/calendar`} day={day}/></>;
}
