import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import HrPage from '@/components/ws/HrPage';

export default async function CompanyHr({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const { data: c } = await (await createClient()).from('companies').select('id').eq('slug', slug).maybeSingle();
  if (!c) notFound();
  return <HrPage base={`/c/${slug}/hr`} companyId={c.id} sp={sp} />;
}
