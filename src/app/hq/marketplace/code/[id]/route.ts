import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

// HQ only (the database refuses anyone else): hands out a download link that expires after one minute.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse('Not found', { status: 404 });
  const supabase = await createClient();
  const { data: t } = await supabase.from('templates').select('code_path').eq('id', id).maybeSingle();
  if (!t?.code_path) return new NextResponse('Not found', { status: 404 });
  const { data } = await supabase.storage.from('template-code').createSignedUrl(t.code_path, 60, { download: true });
  return data?.signedUrl ? NextResponse.redirect(data.signedUrl) : new NextResponse('Not found', { status: 404 });
}
