import Link from 'next/link';
import TemplateForm from '@/components/TemplateForm';
import { createTemplate } from '../../actions';

export default async function NewTemplate({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const sp = await searchParams;
  return (
    <>
      <p><Link href="/sell/dashboard/listings" className="mut">&larr; Listings</Link></p>
      <h1 style={{ fontSize: 46 }}>New template</h1>
      <p className="mut">Save it as a draft first. You upload the code and send it for review on the next page.</p>
      {sp.error && <p role="alert" style={{ color: 'var(--no)' }}>Please check the fields and try again.</p>}
      <TemplateForm action={createTemplate} submit="Save draft" />
    </>
  );
}
