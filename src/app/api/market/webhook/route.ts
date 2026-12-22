import { adminClient } from '@/lib/supabase/admin';
import { signatureOk, verifyTransaction } from '@/lib/paystack';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Paystack tells us a payment succeeded. We do not trust the message alone: the signature must match, and the amount is
// confirmed by asking Paystack directly before the order is marked paid (the database also refuses a wrong amount).
export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > 100000 || !signatureOk(raw, req.headers.get('x-paystack-signature'))) return Response.json({ error: 'Not allowed' }, { status: 401 });
  let evt: { event?: string; data?: { reference?: string } };
  try { evt = JSON.parse(raw); } catch { return Response.json({ ok: true }); }
  const ref = evt.data?.reference;
  if (evt.event !== 'charge.success' || typeof ref !== 'string' || !/^ADM-[0-9a-f]{18}$/.test(ref)) return Response.json({ ok: true });
  try {
    const v = await verifyTransaction(ref);
    // The re-verified transaction must be the same reference, not just any successful one.
    if (v.status === 'success' && v.reference === ref) await adminClient().rpc('market_mark_paid', { p_ref: ref, p_amount: v.amount, p_currency: v.currency });
  } catch { return Response.json({ error: 'Try again' }, { status: 500 }); } // a non-200 makes Paystack retry later
  return Response.json({ ok: true });
}
