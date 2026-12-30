import OperationsPage from '@/components/ws/OperationsPage';
export default async function HqOperations({ searchParams }: { searchParams: Promise<{ tab?: string; ok?: string; err?: string }> }) {
  return <OperationsPage base="/hq/operations" sp={await searchParams} />;
}
