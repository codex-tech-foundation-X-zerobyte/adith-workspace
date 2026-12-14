import HrPage from '@/components/ws/HrPage';

export default async function HqHr({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  return <HrPage base="/hq/hr" sp={await searchParams} />;
}
