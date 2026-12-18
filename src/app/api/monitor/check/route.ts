import { timingSafeEqual } from 'node:crypto';
import { runDueProbes } from '@/lib/probe';

export const runtime = 'nodejs';
export const maxDuration = 60;
export const dynamic = 'force-dynamic';

// Called on a schedule (Vercel Cron sends `Authorization: Bearer <CRON_SECRET>`; any other scheduler can send the same header).
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: 'CRON_SECRET is not set' }, { status: 503 });
  const got = req.headers.get('authorization') ?? '', want = `Bearer ${secret}`;
  if (got.length !== want.length || !timingSafeEqual(Buffer.from(got), Buffer.from(want))) return Response.json({ error: 'Not allowed' }, { status: 401 });
  try { return Response.json(await runDueProbes(false)); } catch { return Response.json({ error: 'Check failed' }, { status: 500 }); }
}
