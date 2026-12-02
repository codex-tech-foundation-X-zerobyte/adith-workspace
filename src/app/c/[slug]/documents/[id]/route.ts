import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

// Download: the database decides if you may see the row; we then hand out a link that expires in one minute.
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse('Not found', { status: 404 });
  const supabase = await createClient();
  const { data: doc } = await supabase.from('documents').select('storage_path, title').eq('id', id).maybeSingle();
  if (!doc) return new NextResponse('Not found', { status: 404 });
  const { data } = await supabase.storage.from('documents').createSignedUrl(doc.storage_path, 60, { download: true });
  if (!data?.signedUrl) return NextResponse.redirect(new URL(`/c/${slug}/documents?error=1`, _req.url));
  return NextResponse.redirect(data.signedUrl);
}
