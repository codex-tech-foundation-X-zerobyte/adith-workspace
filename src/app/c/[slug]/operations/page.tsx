import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import OperationsPage from '@/components/ws/OperationsPage';
export default async function CompanyOperations({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ tab?: string; ok?: string; err?: string }> }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const { data: c } = await (await createClient()).from('companies').select('id').eq('slug', slug).maybeSingle();
  if (!c) notFound();
  return <OperationsPage base={`/c/${slug}/operations`} companyId={c.id} sp={sp} />;
}
