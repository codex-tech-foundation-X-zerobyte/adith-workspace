import { getAccess } from '@/lib/access';
import { calendarEvents, monthOf } from '@/lib/calendarData';
import CalendarView from '@/components/ws/CalendarView';

export default async function HqCalendar({ searchParams }: { searchParams: Promise<{ m?: string; d?: string }> }) {
  const [sp, a] = await Promise.all([searchParams, getAccess()]);
  const ym = monthOf(sp.m), events = await calendarEvents(ym);
  return <CalendarView ym={ym} day={sp.d} events={events} base="/hq/calendar" scopeLabel="the group" legend={(a?.companies ?? []).map((c) => ({ name: c.name, accent: c.accent }))} />;
}
