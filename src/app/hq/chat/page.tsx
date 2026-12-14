import Messenger from '@/components/ws/Messenger';

export default async function HqChat({ searchParams }: { searchParams: Promise<{ dm?: string; ch?: string; q?: string; error?: string }> }) {
  return <Messenger base="/hq/chat" sp={await searchParams} />;
}
