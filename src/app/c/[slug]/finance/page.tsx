import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import FinancePage from '@/components/ws/FinancePage';

export default async function CompanyFinance({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ tab?: string; r?: string; f?: string; ok?: string; err?: string }> }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const { data: c } = await (await createClient()).from('companies').select('id').eq('slug', slug).maybeSingle();
  if (!c) notFound();
  return <FinancePage base={`/c/${slug}/finance`} companyId={c.id} sp={sp} />;
}
