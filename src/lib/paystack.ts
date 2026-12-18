import { createHmac, timingSafeEqual } from 'node:crypto';

// Paystack, written from its public API description. Every call needs PAYSTACK_SECRET_KEY (a test key first, then the live key).
// Amounts are in kobo, the same unit the marketplace stores prices in.
const BASE = 'https://api.paystack.co';
export const paystackReady = () => !!process.env.PAYSTACK_SECRET_KEY;
const key = () => { const k = process.env.PAYSTACK_SECRET_KEY; if (!k) throw new Error('Payments are not set up (PAYSTACK_SECRET_KEY).'); return k; };

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { ...init, cache: 'no-store', signal: AbortSignal.timeout(15000), headers: { authorization: `Bearer ${key()}`, 'content-type': 'application/json', ...(init?.headers ?? {}) } });
  const body = (await res.json().catch(() => null)) as { status?: boolean; message?: string; data?: T } | null;
  if (!res.ok || !body?.status || body.data === undefined) throw new Error(body?.message?.slice(0, 160) || 'The payment provider did not accept the request.');
  return body.data;
}

export async function initTransaction(p: { email: string; amount: number; reference: string; subaccount: string; platformCents: number; callback: string }) {
  return api<{ authorization_url: string; reference: string }>('/transaction/initialize', { method: 'POST', body: JSON.stringify({
    email: p.email, amount: p.amount, currency: 'NGN', reference: p.reference, callback_url: p.callback,
    subaccount: p.subaccount, transaction_charge: p.platformCents, bearer: 'account' }) });
}

export async function verifyTransaction(reference: string) {
  return api<{ status: string; amount: number; currency: string; reference: string }>(`/transaction/verify/${encodeURIComponent(reference)}`);
}

export async function listBanks() {
  const d = await api<{ name: string; code: string; active?: boolean }[]>('/bank?country=nigeria&perPage=100&use_cursor=false');
  return d.filter((b) => b.active !== false).map((b) => ({ name: b.name, code: b.code })).sort((a, b) => a.name.localeCompare(b.name));
}

// The account number goes straight to Paystack and is not kept by us; only the subaccount code that comes back is saved.
export async function createSubaccount(p: { businessName: string; bankCode: string; accountNumber: string }) {
  return api<{ subaccount_code: string; settlement_bank?: string }>('/subaccount', { method: 'POST', body: JSON.stringify({
    business_name: p.businessName, settlement_bank: p.bankCode, account_number: p.accountNumber, percentage_charge: 0 }) });
}

// Paystack signs the raw body with HMAC SHA-512 and your secret key.
export function signatureOk(raw: string, header: string | null): boolean {
  const k = process.env.PAYSTACK_SECRET_KEY;
  if (!k || !header) return false;
  const want = createHmac('sha512', k).update(raw).digest('hex');
  return header.length === want.length && timingSafeEqual(Buffer.from(header), Buffer.from(want));
}
