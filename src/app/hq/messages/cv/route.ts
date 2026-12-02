import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

// Short-lived link to one CV. Storage rules decide who may read it; the path is checked first.
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams.get('p') ?? '';
  if (!/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.[a-z0-9]{2,5}$/i.test(p)) return new NextResponse('Not found', { status: 404 });
  const { data, error } = await (await createClient()).storage.from('applications').createSignedUrl(p, 60);
  if (error || !data?.signedUrl) return new NextResponse('Not found', { status: 404 });
  return NextResponse.redirect(data.signedUrl);
}
