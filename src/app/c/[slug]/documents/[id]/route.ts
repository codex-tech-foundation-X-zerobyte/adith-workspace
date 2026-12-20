import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

// Open or download: the database decides if you may see the row; we then hand out a link that expires in five minutes.
// ?view=1 serves the file inline so the workspace reader can show it without a download.
export async function GET(req: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse('Not found', { status: 404 });
  const supabase = await createClient();
  const { data: doc } = await supabase.from('documents').select('storage_path, title').eq('id', id).maybeSingle();
  if (!doc) return new NextResponse('Not found', { status: 404 });
  const { data } = await supabase.storage.from('documents').createSignedUrl(doc.storage_path, 300, new URL(req.url).searchParams.get('view') === '1' ? undefined : { download: true });
  if (!data?.signedUrl) return NextResponse.redirect(new URL(`/c/${slug}/documents?error=1`, req.url));
  return NextResponse.redirect(data.signedUrl);
}
