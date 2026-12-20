import { notFound } from 'next/navigation';
import { projectDetail } from '@/lib/dashData';
import { asRange } from '@/lib/dashMath';
import ProjectView from './ProjectView';

// One project in full (Super dashboard). The data is loaded here; ProjectView draws it.
export default async function ProjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ range?: string; saved?: string; error?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await projectDetail(id, asRange(sp.range));
  if (!d) notFound();
  return <ProjectView d={d} sp={sp} />;
}
