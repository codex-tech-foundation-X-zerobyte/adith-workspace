// Run: npx tsx tools/tests/paystack.mts   (from the project folder). No network: fetch is faked.
import { createHmac } from 'node:crypto';
import { createSubaccount, initTransaction, listBanks, paystackReady, signatureOk, verifyTransaction } from '../../src/lib/paystack.ts';
let pass = 0, failn = 0;
const t = (name: string, cond: boolean, extra = '') => { cond ? pass++ : failn++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  -> ' + extra : ''}`); };
const calls: { url: string; init?: RequestInit }[] = [];
let reply: { status: number; body: unknown } = { status: 200, body: { status: true, data: {} } };
globalThis.fetch = (async (url: string, init?: RequestInit) => { calls.push({ url, init }); return new Response(JSON.stringify(reply.body), { status: reply.status }); }) as typeof fetch;

t('not ready without a key', !paystackReady());
delete process.env.PAYSTACK_SECRET_KEY;
let threw = false; try { await verifyTransaction('x'); } catch { threw = true; } t('a call without a key refuses', threw && calls.length === 0);
process.env.PAYSTACK_SECRET_KEY = 'sk_test_abc';
t('ready with a key', paystackReady());

const body = JSON.stringify({ event: 'charge.success', data: { reference: 'ADM-0123456789abcdef01' } });
const good = createHmac('sha512', 'sk_test_abc').update(body).digest('hex');
t('a correct signature is accepted', signatureOk(body, good));
t('a wrong signature is refused', !signatureOk(body, good.replace(/.$/, good.endsWith('0') ? '1' : '0')));
t('a body changed after signing is refused', !signatureOk(body + ' ', good));
t('a missing signature is refused', !signatureOk(body, null) && !signatureOk(body, ''));
t('a short signature is refused (no crash)', !signatureOk(body, 'abc'));
const other = createHmac('sha512', 'sk_test_other').update(body).digest('hex');
t('a signature made with another key is refused', !signatureOk(body, other));

reply = { status: 200, body: { status: true, data: { authorization_url: 'https://checkout.paystack.com/abc', reference: 'ADM-1' } } };
let r = await initTransaction({ email: 'b@x.test', amount: 8062500, reference: 'ADM-1', subaccount: 'ACCT_abc123def456', platformCents: 1687500, callback: 'https://site.test/marketplace/order/1?t=2' });
const sent = JSON.parse(String(calls.at(-1)!.init!.body));
t('initialize returns the payment page address', r.authorization_url === 'https://checkout.paystack.com/abc');
t('initialize sends the amount in kobo, our flat share and the seller subaccount', sent.amount === 8062500 && sent.transaction_charge === 1687500 && sent.subaccount === 'ACCT_abc123def456' && sent.currency === 'NGN' && sent.bearer === 'account', JSON.stringify(sent));
t('the secret key is sent as a bearer token, to the right host', (calls.at(-1)!.init!.headers as Record<string, string>).authorization === 'Bearer sk_test_abc' && calls.at(-1)!.url.startsWith('https://api.paystack.co/transaction/initialize'));

reply = { status: 200, body: { status: true, data: { status: 'success', amount: 8062500, currency: 'NGN', reference: 'ADM-1' } } };
const v = await verifyTransaction('ADM-1/../../x');
t('verify returns status, amount and currency', v.status === 'success' && v.amount === 8062500 && v.currency === 'NGN');
t('the reference is escaped in the address', calls.at(-1)!.url.endsWith('/transaction/verify/ADM-1%2F..%2F..%2Fx'));

reply = { status: 200, body: { status: true, data: [{ name: 'Zenith Bank', code: '057', active: true }, { name: 'Access Bank', code: '044', active: true }, { name: 'Old Bank', code: '999', active: false }] } };
const banks = await listBanks();
t('banks are listed A to Z without inactive ones', banks.map((b) => b.name).join(',') === 'Access Bank,Zenith Bank');

reply = { status: 200, body: { status: true, data: { subaccount_code: 'ACCT_xyz789xyz789' } } };
const sub = await createSubaccount({ businessName: 'Studio Nine', bankCode: '044', accountNumber: '0123456789' });
const sb = JSON.parse(String(calls.at(-1)!.init!.body));
t('subaccount creation returns only the code', sub.subaccount_code === 'ACCT_xyz789xyz789');
t('subaccount is created with no default percentage (our flat share is set per payment)', sb.percentage_charge === 0 && sb.settlement_bank === '044');

reply = { status: 400, body: { status: false, message: 'Invalid key' } };
let msg = ''; try { await verifyTransaction('x'); } catch (e) { msg = (e as Error).message; }
t('a refusal from Paystack becomes a clear error', msg === 'Invalid key');
reply = { status: 200, body: { status: false, message: 'Nope' } };
msg = ''; try { await listBanks(); } catch (e) { msg = (e as Error).message; } t('status:false is an error even with HTTP 200', msg === 'Nope');
reply = { status: 502, body: null };
msg = ''; try { await listBanks(); } catch (e) { msg = (e as Error).message; } t('an empty failure gives a generic message', msg.length > 5);
console.log(`\n${pass} passed, ${failn} failed`);
