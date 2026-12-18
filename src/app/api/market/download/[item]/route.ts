import { NextResponse } from 'next/server';
import { adminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// A file is handed out only for a PAID order, to whoever holds the order link (or is signed in as the buyer). The link lives one minute.
export async function GET(req: Request, { params }: { params: Promise<{ item: string }> }) {
  const { item } = await params, token = new URL(req.url).searchParams.get('t');
  if (!/^[0-9a-f-]{36}$/i.test(item) || (token && !/^[0-9a-f]{64}$/.test(token))) return new NextResponse('Not found', { status: 404 });
  const { data: { user } } = await (await createClient()).auth.getUser();
  const admin = adminClient();
  const { data: path } = await admin.rpc('market_download_path', { p_item: item, p_token: token, p_user: user?.id ?? null });
  if (typeof path !== 'string') return new NextResponse('Not found', { status: 404 });
  const { data } = await admin.storage.from('template-code').createSignedUrl(path, 60, { download: true });
  if (!data?.signedUrl) return new NextResponse('The file is not available right now.', { status: 503 });
  return NextResponse.redirect(data.signedUrl, 302);
}
