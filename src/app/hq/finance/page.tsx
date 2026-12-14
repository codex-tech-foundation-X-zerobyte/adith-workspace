import FinancePage from '@/components/ws/FinancePage';

export default async function HqFinance({ searchParams }: { searchParams: Promise<{ tab?: string; r?: string; f?: string; ok?: string; err?: string }> }) {
  return <FinancePage base="/hq/finance" sp={await searchParams} />;
}
