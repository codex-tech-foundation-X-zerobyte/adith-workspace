import { getAccess } from '@/lib/access';
import { calendarEvents, monthOf } from '@/lib/calendarData';
import CalendarView from '@/components/ws/CalendarView';
import { officeData } from '@/lib/officeData';
import { ScheduleForm } from '@/components/ws/OfficeViews';
export default async function HqCalendar({ searchParams }: { searchParams: Promise<{ m?: string; d?: string; saved?:string; error?:string }> }) {
  const [sp, a] = await Promise.all([searchParams, getAccess()]);
  const ym = monthOf(sp.m), events = await calendarEvents(ym), d=await officeData();
  const day=sp.d&&/^\d{4}-\d{2}-\d{2}$/.test(sp.d)?sp.d:new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Lagos'});
  return <>{sp.saved&&<p role="status" style={{color:'var(--cb)',margin:'0 8px'}}>{sp.saved}</p>}{sp.error&&<p role="alert" style={{color:'var(--no)',margin:'0 8px'}}>{sp.error}</p>}<CalendarView ym={ym} day={sp.d} events={events} base="/hq/calendar" scopeLabel="the group" legend={(a?.companies ?? []).map((c) => ({ name: c.name, accent: c.accent }))} /><ScheduleForm d={d} path="/hq/calendar" day={day}/></>;
}
