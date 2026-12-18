import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { adminClient } from '@/lib/supabase/admin';
import { listBanks, paystackReady } from '@/lib/paystack';
import { savePayout } from './actions';

export const dynamic = 'force-dynamic';
const ERR: Record<string, string> = { details: 'Check the business name, the bank and the 10-digit account number.', bank: 'Your bank did not accept those details. Check them and try again.', off: 'Payouts are not available yet. Please try again later.' };

export default async function Payouts({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { data: vendor } = await supabase.from('vendors').select('id, display_name, status').eq('user_id', user.id).maybeSingle();
  if (!vendor || vendor.status !== 'approved') redirect('/sell/dashboard');
  const [{ data: st }, payout] = await Promise.all([
    supabase.from('market_settings').select('fee_percent, payments_enabled').maybeSingle(),
    adminClient().from('vendor_payouts').select('bank, set_at').eq('vendor_id', vendor.id).maybeSingle().then((r) => r.data, () => null),
  ]);
  let banks: { name: string; code: string }[] = [];
  if (paystackReady()) { try { banks = await listBanks(); } catch { banks = []; } }
  return (
    <div style={{ padding: '30px 0 80px', maxWidth: 640, display: 'grid', gap: 18 }}>
      <h1 style={{ fontSize: 32 }}>Payouts</h1>
      <p className="mut" style={{ margin: 0, lineHeight: 1.6 }}>When someone buys your template, the payment is split automatically: your share goes to the bank account below and our fee ({st?.fee_percent ?? 15}% of the template price) stays with us. We never see or store your account number; our payment provider keeps it.</p>
      {sp.saved && <p role="status" style={{ color: 'var(--ac)', margin: 0 }}>Saved. Your payout account is ready.</p>}
      {sp.error && <p role="alert" style={{ color: 'var(--no)', margin: 0 }}>{ERR[sp.error] ?? 'That did not work. Please try again.'}</p>}
      <div className="card" style={{ display: 'grid', gap: 6 }}>
        <div className="mono mut">Status</div>
        <div style={{ fontSize: 18 }}>{payout ? `Ready · ${payout.bank ?? 'bank account'}` : 'Not set up yet'}</div>
        {!st?.payments_enabled && <p className="mut" style={{ fontSize: 13, margin: '6px 0 0' }}>Payments on the marketplace are not switched on yet. You can set up your account now, so you are ready on day one.</p>}
        {!payout && st?.payments_enabled && <p className="mut" style={{ fontSize: 13, margin: '6px 0 0' }}>Buyers cannot purchase your templates until this is done.</p>}
      </div>
      <form action={savePayout} className="card" style={{ display: 'grid', gap: 14 }}>
        <h2 style={{ fontSize: 20 }}>{payout ? 'Change payout account' : 'Set up payouts'}</h2>
        <label className="lb">Business or account name<input className="in" name="business" required minLength={2} maxLength={80} defaultValue={vendor.display_name} /></label>
        <label className="lb">Bank
          <select className="in" name="bank" required defaultValue="" disabled={banks.length === 0}><option value="" disabled>{banks.length ? 'Choose your bank' : 'Banks are not available right now'}</option>{banks.map((b) => <option key={b.code} value={`${b.code}|${b.name}`}>{b.name}</option>)}</select></label>
        <label className="lb">Account number (10 digits)<input className="in" name="account" required inputMode="numeric" pattern="[0-9 ]{10,14}" maxLength={14} autoComplete="off" /></label>
        <button className="btn pri" type="submit" disabled={banks.length === 0}>{payout ? 'Save new account' : 'Save payout account'}</button>
      </form>
    </div>);
}
