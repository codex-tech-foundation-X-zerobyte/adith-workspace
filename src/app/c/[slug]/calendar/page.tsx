import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { calendarEvents, monthOf } from '@/lib/calendarData';
import CalendarView from '@/components/ws/CalendarView';

export default async function CompanyCalendar({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ m?: string; d?: string }> }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const supabase = await createClient();
  const { data: company } = await supabase.from('companies').select('id, name, accent').eq('slug', slug).maybeSingle();
  if (!company) notFound();
  const ym = monthOf(sp.m), events = await calendarEvents(ym, company.id);
  return <CalendarView ym={ym} day={sp.d} events={events} base={`/c/${slug}/calendar`} scopeLabel={company.name} legend={[{ name: company.name, accent: company.accent }]} />;
}
