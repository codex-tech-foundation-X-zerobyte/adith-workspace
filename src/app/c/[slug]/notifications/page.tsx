import { createClient } from '@/lib/supabase/server';
import NotificationsView, { type Notif } from '@/components/ws/NotificationsView';

export default async function CompanyNotifications({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const supabase = await createClient();
  const { data } = await supabase.from('office_notifications')
    .select('id,kind,title,body,href,read_at,created_at').order('created_at', { ascending: false }).limit(100);
  return <NotificationsView items={(data ?? []) as Notif[]} back={`/c/${slug}/notifications`} settingsHref="/account#notifications" />;
}
