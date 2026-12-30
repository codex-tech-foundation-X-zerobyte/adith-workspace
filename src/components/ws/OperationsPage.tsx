import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { money } from '@/lib/financeData';
import { BarChart } from '@/components/Charts';
import * as A from '@/app/operations-actions';

type SP = { tab?: string; ok?: string; err?: string };
const card = { border: '1px solid var(--bd)', borderRadius: 16, padding: 18, display: 'grid', gap: 12 } as const;
const grid = { display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit,minmax(min(320px,100%),1fr))' } as const;

export default async function OperationsPage({ base, companyId, sp }: { base: string; companyId?: string; sp: SP }) {
  const tab = ['payroll', 'support', 'trash'].includes(sp.tab ?? '') ? sp.tab! : 'payroll';
  const sb = await createClient();
  const scope = <T,>(q: T): T => (companyId ? (q as unknown as { eq: (c: string, v: string) => T }).eq('company_id', companyId) : q);
  const [{ data: batches }, { data: tickets }, { data: trash }, { data: cos }] = await Promise.all([
    scope(sb.from('payroll_batches').select('*').order('created_at', { ascending: false }).limit(100)),
    scope(sb.from('support_tickets').select('*').order('created_at', { ascending: false }).limit(200)),
    scope(sb.from('trash_items').select('*').order('deleted_at', { ascending: false }).limit(200)),
    sb.from('companies').select('id,name').order('name'),
  ]);
  const batchIds = (batches ?? []).map((b) => b.id);
  const ticketIds = (tickets ?? []).map((t) => t.id);
  const [{ data: items }, { data: callbacks }] = await Promise.all([
    batchIds.length ? sb.from('payroll_items').select('*').in('batch_id', batchIds).order('created_at') : Promise.resolve({ data: [] as never[] }),
    ticketIds.length ? sb.from('support_callbacks').select('*').in('ticket_id', ticketIds).order('created_at', { ascending: false }) : Promise.resolve({ data: [] as never[] }),
  ]);
  const coName = new Map((cos ?? []).map((c) => [c.id, c.name]));
  const totalPayroll = (items ?? []).reduce((s, i) => s + Number(i.amount), 0);
  const paidPayroll = (items ?? []).filter((i) => i.status === 'paid').reduce((s, i) => s + Number(i.amount), 0);
  const openTickets = (tickets ?? []).filter((t) => !['resolved', 'closed'].includes(t.status)).length;
  const chart = ['draft', 'authorised', 'paid', 'cancelled'].map((s) => ({ label: s, value: (batches ?? []).filter((b) => b.status === s).length }));
  const firstCompany = companyId ?? (cos?.[0]?.id as string | undefined);

  return (
    <div style={{ display: 'grid', gap: 20 }}>
      <header>
        <h1 style={{ margin: 0 }}>Operations</h1>
        <p className="mut">Payroll, support desk and trash. Fund requests live in Finance.</p>
      </header>
      {sp.ok && <p role="status" style={{ ...card, borderColor: 'var(--ac)' }}>{sp.ok}</p>}
      {sp.err && <p role="alert" style={{ ...card, borderColor: 'var(--no)' }}>{sp.err}</p>}
      <div style={grid}>
        <div style={card}><span className="mut">Payroll total</span><b style={{ fontSize: 28 }}>{money(totalPayroll, 'NGN')}</b><span className="mut">{money(paidPayroll, 'NGN')} paid</span></div>
        <div style={card}><span className="mut">Open tickets</span><b style={{ fontSize: 28 }}>{openTickets}</b><span className="mut">{(tickets ?? []).length} total</span></div>
        <div style={card}><span className="mut">In trash</span><b style={{ fontSize: 28 }}>{(trash ?? []).filter((t) => !t.restored_at).length}</b><span className="mut">restorable by admins</span></div>
        <div style={card}><span className="mut">Payroll batches by status</span><BarChart data={chart} label="Payroll batches by status" /></div>
      </div>
      <nav style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {['payroll', 'support', 'trash'].map((t) => (
          <Link key={t} href={`${base}?tab=${t}`} className={tab === t ? 'btn pri' : 'btn'}>{t[0].toUpperCase() + t.slice(1)}</Link>
        ))}
      </nav>

      {tab === 'payroll' && (
        <div style={{ display: 'grid', gap: 16 }}>
          {firstCompany && (
            <form action={A.createBatch.bind(null, base, firstCompany)} style={card}>
              <b>New payroll batch</b>
              <input name="title" required placeholder="Title, e.g. January salaries" />
              <input name="period_label" required placeholder="Period, e.g. 2027-01" />
              <button className="btn pri" type="submit">Create batch</button>
            </form>
          )}
          {(batches ?? []).length === 0 && <p className="mut">No payroll batches yet.</p>}
          {(batches ?? []).map((b) => {
            const rows = (items ?? []).filter((i) => i.batch_id === b.id);
            return (
              <section key={b.id} style={card}>
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <b>{b.title}</b><span className="mut">{coName.get(b.company_id) ?? ''} · {b.period_label} · {b.status} · {money(rows.reduce((s, i) => s + Number(i.amount), 0), 'NGN')}</span>
                </div>
                {rows.map((i) => (
                  <div key={i.id} style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                    <span>{i.recipient_name} <span className="mut">{i.note}</span></span>
                    <span>{money(Number(i.amount), 'NGN')} · {i.status}{i.payment_ref ? ` · ${i.payment_ref}` : ''}</span>
                    {i.status !== 'paid' && b.status === 'authorised' && (
                      <form action={A.itemPaid.bind(null, base, i.id)} style={{ display: 'flex', gap: 8 }}>
                        <input name="payment_ref" placeholder="Payment reference" style={{ height: 40 }} />
                        <button className="btn" type="submit">Mark paid</button>
                      </form>
                    )}
                  </div>
                ))}
                {b.status === 'draft' && (
                  <>
                    <form action={A.addPayrollItem.bind(null, base)} style={{ display: 'grid', gap: 8 }}>
                      <input type="hidden" name="batch_id" value={b.id} />
                      <input name="recipient_name" required placeholder="Recipient name" />
                      <input name="amount" required inputMode="decimal" placeholder="Amount in naira" />
                      <input name="note" placeholder="Note (optional)" />
                      <button className="btn" type="submit">Add recipient</button>
                    </form>
                    <form action={A.batchStatus.bind(null, base, b.id, 'authorised')}><button className="btn pri" type="submit">Authorise batch</button></form>
                  </>
                )}
                {b.status === 'authorised' && <form action={A.batchStatus.bind(null, base, b.id, 'paid')}><button className="btn pri" type="submit">Mark batch paid</button></form>}
              </section>
            );
          })}
        </div>
      )}

      {tab === 'support' && (
        <div style={{ display: 'grid', gap: 16 }}>
          {firstCompany && (
            <form action={A.createTicket.bind(null, base, firstCompany)} style={card}>
              <b>New support ticket</b>
              <input name="title" required placeholder="What is the issue?" />
              <textarea name="details" placeholder="Details" rows={3} />
              <input name="requester_name" placeholder="Requester name" />
              <input name="requester_contact" placeholder="Phone or email" />
              <select name="priority" defaultValue="normal"><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option></select>
              <button className="btn pri" type="submit">Open ticket</button>
            </form>
          )}
          {(tickets ?? []).length === 0 && <p className="mut">No support tickets yet.</p>}
          {(tickets ?? []).map((t) => (
            <section key={t.id} style={card}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <b>{t.title}</b><span className="mut">{coName.get(t.company_id) ?? ''} · {t.priority} · {t.status.replace('_', ' ')}</span>
              </div>
              {t.details && <p style={{ margin: 0 }}>{t.details}</p>}
              <span className="mut">{t.requester_name} {t.requester_contact}</span>
              {(callbacks ?? []).filter((c) => c.ticket_id === t.id).map((c) => (
                <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <span>{c.note} <span className="mut">{c.done_at ? 'done' : c.due_at ? `due ${new Date(c.due_at).toLocaleString()}` : 'open'}</span></span>
                  {!c.done_at && <form action={A.callbackDone.bind(null, base, c.id)}><button className="btn" type="submit">Callback done</button></form>}
                </div>
              ))}
              <form action={A.addCallback.bind(null, base)} style={{ display: 'grid', gap: 8 }}>
                <input type="hidden" name="ticket_id" value={t.id} />
                <input name="note" required placeholder="Callback note" />
                <input name="due_at" type="datetime-local" />
                <button className="btn" type="submit">Add callback</button>
              </form>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {['in_progress', 'waiting', 'resolved', 'closed'].filter((s) => s !== t.status).map((s) => (
                  <form key={s} action={A.ticketStatus.bind(null, base, t.id, s)}><button className="btn" type="submit">{s.replace('_', ' ')}</button></form>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {tab === 'trash' && (
        <div style={{ display: 'grid', gap: 16 }}>
          {(trash ?? []).length === 0 && <p className="mut">Trash is empty. Deleted records with a snapshot will appear here for admins to restore or purge.</p>}
          {(trash ?? []).map((t) => (
            <section key={t.id} style={card}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <b>{t.title}</b><span className="mut">{t.kind} · {coName.get(t.company_id) ?? 'Group'} · deleted {new Date(t.deleted_at).toLocaleString()}{t.restored_at ? ' · restored' : ''}</span>
              </div>
              <pre style={{ overflowX: 'auto', margin: 0, fontSize: 12 }}>{JSON.stringify(t.payload, null, 2)}</pre>
              {!t.restored_at && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <form action={A.trashRestore.bind(null, base, t.id)}><button className="btn pri" type="submit">Restore</button></form>
                  <form action={A.trashPurge.bind(null, base, t.id)}><button className="btn" type="submit">Delete forever</button></form>
                </div>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
