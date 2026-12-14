import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import Messenger from '@/components/ws/Messenger';

export default async function Chat({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ dm?: string; ch?: string; q?: string; error?: string }> }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const supabase = await createClient();
  const { data: company } = await supabase.from('companies').select('id').eq('slug', slug).maybeSingle();
  if (!company) notFound();
  const { data: canCreate } = await supabase.rpc('can_approve', { cid: company.id });
  return <Messenger base={`/c/${slug}/chat`} slug={slug} companyId={company.id} canCreate={!!canCreate} sp={sp} />;
}
