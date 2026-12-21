import Link from 'next/link';
import { RichText } from '@/components/Markdown';
import { createClient } from '@/lib/supabase/server';
import { PageHead, StatRow, Ring } from './Bits';
import { when } from '@/lib/names';
import { loadFinance, money, moneyShort, myStep, canPay, canReconcile, STATUS_LABEL, STEPS, type Req, type Budget } from '@/lib/financeData';
import { submitRequest, editRequest, cancelRequest, reviewRequest, payRequest, reconcileRequest } from '@/app/finance-actions';
import { Bar, BudgetsTab, AllocationTab, RenewalsTab, TeamTab, Matrix } from './FinanceTabs';

type SP = { tab?: string; r?: string; f?: string; ok?: string; err?: string };
const TAB_LABEL: Record<string, string> = { overview: 'Overview', requests: 'Requests', budgets: 'Budgets', allocation: 'Allocation', renewals: 'Renewals', team: 'Team' };
const CATS = ['general', 'equipment', 'software', 'travel', 'services', 'marketing', 'training', 'utilities'];
const STEP_LABEL = ['Finance', 'Department', 'Main admin', 'Paid', 'Reconciled'];
const reached = (s: string) => ({ pending_finance: 0, pending_department: 1, pending_final: 2, approved: 3, paid: 4, reconciled: 5 } as Record<string, number>)[s];
const open = (s: string) => ['pending_finance', 'pending_department', 'pending_final', 'approved', 'paid', 'returned'].includes(s);
const inPeriod = (b: Budget, d: string) => { const s = new Date(b.startsOn + 'T00:00:00Z'), e = new Date(s); e.setUTCMonth(e.getUTCMonth() + (b.period === 'month' ? 1 : b.period === 'quarter' ? 3 : 12)); const t = new Date(d + 'T00:00:00Z'); return t >= s && t < e; };

// Finance (design view 18). Overview as designed; Requests, Budgets, Allocation, Renewals and Team behind the tabs.
export default async function FinancePage({ base, companyId, sp }: { base: string; companyId?: string; sp: SP }) {
  const d = await loadFinance(companyId), { me, currency } = d, today = new Date().toISOString().slice(0, 10);
  const anyFin = me.isHq || Object.values(me.fin).some((f) => f.finance || f.admin), anyMgr = me.isHq || Object.values(me.fin).some((f) => f.manager);
  const tabs = ['overview', 'requests', ...(anyFin ? ['budgets', 'allocation', 'renewals'] : []), ...(me.isHq ? ['team'] : [])];
  const tab = tabs.includes(sp.tab ?? '') ? sp.tab! : 'overview';
  const active = d.budgets.filter((b) => inPeriod(b, today));
  const used = (b: Budget) => ({ spent: b.paid + b.reconciled, com: b.pending + b.approved });
  const total = active.reduce((n, b) => n + b.amount, 0), spent = active.reduce((n, b) => n + used(b).spent, 0), com = active.reduce((n, b) => n + used(b).com, 0);
  const todo = d.requests.filter((r) => myStep(r, me) || canPay(r, me) || canReconcile(r, me));
  const flash = sp.err ? <p role="alert" style={{ color: 'var(--no)', margin: '0 8px' }}>{sp.err}</p> : sp.ok ? <p role="status" style={{ color: 'var(--ac)', margin: '0 8px' }}>{sp.ok}</p> : null;
  const supabase = await createClient();
  const log = tab === 'team' ? ((await supabase.from('finance_change_log').select('id, table_name, action, at').order('at', { ascending: false }).limit(15)).data ?? []) : [];
  const payers = d.companies.filter((c) => me.fin[c.id]?.manager);
  return (
    <>
      <PageHead title="Finance" sub={`Budgets, expense requests and intercompany allocation. Amounts in ${currency}.`}
        right={<div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}><div className="seg">{tabs.map((t) => <Link key={t} href={`${base}?tab=${t}`} className={t === tab ? 'on' : ''}>{TAB_LABEL[t]}{t === 'requests' && todo.length > 0 ? ` · ${todo.length}` : ''}</Link>)}</div>
          <NewRequest base={base} fixedCompany={companyId ?? null} companies={d.companies} departments={d.departments} currency={currency} /></div>} />
      {flash}
      {tab === 'overview' && (
        <>
          <StatRow stats={[{ label: 'Budget this period', value: total ? moneyShort(total, currency) : '–' }, { label: 'Spent', value: moneyShort(spent, currency) }, { label: 'Committed', value: moneyShort(com, currency) }, { label: 'Waiting for you', value: todo.length, color: todo.length ? 'var(--ac)' : undefined }]} />
          <div className="g2 stg" style={{ alignItems: 'start' }}>
            <div className="gl cd"><div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><h3 style={{ fontSize: 19 }}>Budget against spend</h3><span className="mut" style={{ fontSize: 12, display: 'flex', gap: 12, alignItems: 'center' }}><span><i style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 3, background: 'var(--ac)', marginRight: 6 }} />Spent</span><span><i style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 3, background: 'var(--ac)', opacity: .35, marginRight: 6 }} />Committed</span></span></div>
              <div style={{ display: 'grid', gap: 18, marginTop: 18 }}>
                {active.slice(0, 7).map((b) => { const u = used(b), over = u.spent + u.com > b.amount; return (
                  <div key={b.id}><div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, marginBottom: 7, gap: 10 }}><span>{b.name}<span className="mut" style={{ fontSize: 12 }}> · {b.company}</span>{over && <span className="chip" style={{ color: 'var(--no)', marginLeft: 8 }}>Over budget</span>}</span><span className="mut" style={{ fontSize: 13 }}>{moneyShort(u.spent, currency)} spent{u.com ? `, ${moneyShort(u.com, currency)} committed` : ''} of {moneyShort(b.amount, currency)}</span></div><Bar b={b} /></div>); })}
                {active.length === 0 && <div className="mut" style={{ fontSize: 14 }}>No budget is running this period.{anyMgr ? ' Add one on the Budgets tab.' : ''}</div>}
              </div></div>
            <div className="gl cd" style={{ textAlign: 'center' }}><div className="mono mut">Utilisation</div><Ring pct={total ? Math.round(((spent + com) / total) * 100) : 0} size={150} /><div className="mut" style={{ fontSize: 13 }}>of this period’s budget is spent or committed</div></div>
          </div>
          <div className="g2 stg" style={{ alignItems: 'start' }}>
            <div className="gl cd"><div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><h3 style={{ fontSize: 19 }}>Expense requests</h3><Link href={`${base}?tab=requests`} className="mut" style={{ fontSize: 13 }}>See all</Link></div>
              <div style={{ marginTop: 10 }}>
                {[...todo, ...d.requests.filter((r) => !todo.includes(r) && open(r.status))].slice(0, 6).map((r) => { const step = myStep(r, me); return (
                  <div key={r.id} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '12px 0', borderTop: '1px solid var(--gb)', fontSize: 14 }}>
                    <Link href={`${base}?tab=requests&r=${r.id}`} style={{ flex: 1, minWidth: 0, color: 'inherit', textDecoration: 'none' }}><div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.title}</div><div className="mut" style={{ fontSize: 12 }}>{r.company} · {r.requester} · {money(r.amount, currency)}</div></Link>
                    {step ? <form action={reviewRequest.bind(null, base, r.id, r.version, step)}><input type="hidden" name="decision" value="approved" /><input type="hidden" name="tab" value="overview" /><button className="pb" style={{ height: 32 }}>Approve</button></form>
                      : <span className="chip" style={{ color: r.status === 'returned' ? '#F5B544' : undefined }}>{canPay(r, me) ? 'Ready to pay' : canReconcile(r, me) ? 'Reconcile' : STATUS_LABEL[r.status]}</span>}
                  </div>); })}
                {!d.requests.some((r) => open(r.status)) && <div className="mut" style={{ fontSize: 14 }}>No open requests.</div>}
              </div></div>
            <div style={{ display: 'grid', gap: 16 }}>
              {d.companies.length > 1 && <div className="gl cd"><h3 style={{ fontSize: 19, marginBottom: 6 }}>Intercompany allocation</h3><Matrix companies={d.companies} allocs={d.allocs} currency={currency} /></div>}
              {d.renewals.filter((x) => new Date(x.nextDue).getTime() - Date.now() < 30 * 86400000).length > 0 && <div className="gl cd"><h3 style={{ fontSize: 19 }}>Renewals due soon</h3><div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>{d.renewals.filter((x) => new Date(x.nextDue).getTime() - Date.now() < 30 * 86400000).map((x) => <span key={x.id} className="chip" style={{ color: x.critical ? 'var(--no)' : undefined, padding: '8px 12px' }}>{x.name} · {x.nextDue}</span>)}</div></div>}
            </div>
          </div>
        </>)}
      {tab === 'requests' && <Requests base={base} d={d} sel={sp.r} filter={sp.f ?? 'all'} todo={todo} />}
      {tab === 'budgets' && <BudgetsTab back={base} currency={currency} budgets={d.budgets} companies={d.companies.filter((c) => me.fin[c.id]?.manager)} departments={d.departments} canCreate={anyMgr} />}
      {tab === 'allocation' && <AllocationTab back={base} currency={currency} companies={d.companies} allocs={d.allocs} payers={payers} />}
      {tab === 'renewals' && <RenewalsTab back={base} currency={currency} renewals={d.renewals} companies={d.companies.filter((c) => me.fin[c.id]?.manager || me.fin[c.id]?.admin)} canAdd={d.companies.some((c) => me.fin[c.id]?.manager || me.fin[c.id]?.admin)} />}
      {tab === 'team' && <TeamTab back={base} currency={currency} members={d.members} companies={d.companies} log={log as { id: string; table_name: string; action: string; at: string }[]} />}
    </>
  );
}

function NewRequest({ base, fixedCompany, companies, departments, currency }: { base: string; fixedCompany: string | null; companies: { id: string; name: string }[]; departments: { id: string; name: string; companyId: string }[]; currency: string }) {
  return (
    <details className="npd"><summary className="pb pri">New request</summary>
      <form action={submitRequest.bind(null, base, fixedCompany)} className="npf" style={{ display: 'grid', gap: 10 }}>
        {!fixedCompany && <><label className="mono mut" htmlFor="nc">Company</label><select id="nc" name="company_id" required>{companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></>}
        <label className="mono mut" htmlFor="nt">What do you need to pay for?</label><input id="nt" name="title" required minLength={3} maxLength={120} placeholder="Four laptops for the design team" />
        <label className="mono mut" htmlFor="na">Amount ({currency})</label><input id="na" name="amount" inputMode="decimal" required placeholder="2,000,000" />
        <label className="mono mut" htmlFor="nd">Department</label><select id="nd" name="department_id"><option value="">Not for one department</option>{departments.filter((x) => !fixedCompany || x.companyId === fixedCompany).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        <label className="mono mut" htmlFor="nk">Category</label><input id="nk" name="category" list="ncats" defaultValue="general" /><datalist id="ncats">{CATS.map((c) => <option key={c} value={c} />)}</datalist>
        <label className="mono mut" htmlFor="nv">Vendor (optional)</label><input id="nv" name="vendor" maxLength={120} />
        <label className="mono mut" htmlFor="nb">Needed by (optional)</label><input id="nb" name="needed_by" type="date" />
        <label className="mono mut" htmlFor="ne">Why is it needed?</label><textarea id="ne" name="details" rows={3} maxLength={2000} />
        <button className="pb pri" type="submit">Send for approval</button>
      </form></details>
  );
}

async function Requests({ base, d, sel, filter, todo }: { base: string; d: Awaited<ReturnType<typeof loadFinance>>; sel?: string; filter: string; todo: Req[] }) {
  const { me, currency } = d;
  const list = d.requests.filter((r) => filter === 'needs' ? todo.includes(r) : filter === 'mine' ? r.requesterId === me.id : filter === 'open' ? open(r.status) : filter === 'done' ? !open(r.status) : true);
  const r = d.requests.find((x) => x.id === sel) ?? list[0];
  const trail = r ? d.reviews.filter((x) => x.requestId === r.id) : [];
  const step = r ? myStep(r, me) : null, bud = r ? d.budgets.filter((b) => b.companyId === r.companyId && (!b.deptId || b.deptId === r.departmentId) && (!b.category || b.category === r.category) && inPeriod(b, r.neededBy ?? r.createdAt.slice(0, 10))).sort((a, b) => Number(!!b.deptId) + Number(!!b.category) - Number(!!a.deptId) - Number(!!a.category))[0] : undefined;
  const mine = !!r && r.requesterId === me.id, editable = mine && ['pending_finance', 'pending_department', 'pending_final', 'returned'].includes(r!.status);
  return (
    <div className="stg fnq">
      <div className="gl" style={{ padding: '6px 0', overflow: 'hidden' }}>
        <div style={{ display: 'flex', gap: 8, padding: '14px 16px', flexWrap: 'wrap' }}>{[['all', 'All'], ['needs', `Needs me${todo.length ? ` · ${todo.length}` : ''}`], ['mine', 'Mine'], ['open', 'Open'], ['done', 'Closed']].map(([k, l]) => <Link key={k} href={`${base}?tab=requests&f=${k}`} className={`pill2${filter === k ? ' on' : ''}`}>{l}</Link>)}</div>
        {list.map((x) => <Link key={x.id} href={`${base}?tab=requests&f=${filter}&r=${x.id}`} className={`fr${r?.id === x.id ? ' on' : ''}`} style={{ gridTemplateColumns: '1fr auto', textDecoration: 'none', padding: '13px 16px' }}><span><div style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{x.title}</div><div className="mut" style={{ fontSize: 12 }}>{x.company} · {x.requester} · {STATUS_LABEL[x.status]}</div></span><span>{moneyShort(x.amount, currency)}</span></Link>)}
        {list.length === 0 && <div className="mut" style={{ padding: '6px 16px 18px', fontSize: 14 }}>Nothing here.</div>}
      </div>
      {r && (
        <div className="gl cd" style={{ padding: 26 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}><div><div className="mono mut">{r.company}{r.dept ? ` · ${r.dept}` : ''} · {r.category}</div><h3 style={{ fontSize: 26, margin: '8px 0 4px' }}>{r.title}</h3><div className="mut" style={{ fontSize: 13 }}>From {r.requester} · {when(r.createdAt)}{r.neededBy ? ` · needed by ${r.neededBy}` : ''}{r.vendor ? ` · ${r.vendor}` : ''}</div></div><div style={{ fontSize: 28 }}>{money(r.amount, currency)}</div></div>
          {r.details && <div className="mut" style={{ fontSize: 15, lineHeight: 1.7, margin: '16px 0 0' }}><RichText text={r.details} /></div>}
          {reached(r.status) !== undefined ? (
            <ol style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 8, listStyle: 'none', padding: 0, margin: '24px 0 0' }} aria-label="Progress">
              {STEPS.map((s, i) => { const n = reached(r.status), state = i < n ? 'done' : i === n ? 'now' : 'next'; return <li key={s} style={{ fontSize: 12 }}><div style={{ height: 5, borderRadius: 9999, background: state === 'next' ? 'var(--tx)' : 'var(--ac)', opacity: state === 'now' ? .5 : 1 }} /><div style={{ marginTop: 6, color: state === 'next' ? 'var(--mut)' : 'var(--ink)' }}>{state === 'done' ? '✓ ' : ''}{STEP_LABEL[i]}</div></li>; })}
            </ol>) : <div style={{ marginTop: 18 }}><span className="chip" style={{ color: r.status === 'rejected' ? 'var(--no)' : '#F5B544' }}>{STATUS_LABEL[r.status]}</span></div>}
          <div className="mut" style={{ fontSize: 13, marginTop: 12 }}>{STATUS_LABEL[r.status]}{r.paymentRef ? ` · reference ${r.paymentRef}` : ''}{r.paidAmount != null ? ` · paid ${money(r.paidAmount, currency)}` : ''}{r.variance ? ` · difference: ${r.variance}` : ''}</div>
          {bud && (() => { const u = bud.paid + bud.reconciled + bud.pending + bud.approved, left = bud.amount - u; return <div style={{ marginTop: 16, padding: 14, borderRadius: 14, background: 'var(--gh)', border: '1px solid var(--gb)', fontSize: 14 }}><div className="mono mut" style={{ marginBottom: 6 }}>Budget impact</div>{bud.name}: {money(u, currency)} of {money(bud.amount, currency)} used or committed (this request included while it is open). {left < 0 ? <b style={{ color: 'var(--no)' }}>Over budget by {money(-left, currency)}.</b> : <>{money(left, currency)} left.</>}</div>; })()}
          {trail.length > 0 && <div style={{ marginTop: 22 }}><div className="mono mut" style={{ marginBottom: 8 }}>Review trail</div>{trail.map((t) => <div key={t.id} style={{ padding: '9px 0', borderTop: '1px solid var(--gb)', fontSize: 14 }}>{t.reviewer} {t.decision} the {t.step === 'final' ? 'main admin' : t.step} step{t.covering ? ' (covering for the department)' : ''}<span className="mut" style={{ fontSize: 12 }}> · {when(t.at)}{t.version !== r.version ? ' · earlier version' : ''}</span>{t.note && <div className="mut" style={{ fontSize: 13 }}><RichText text={t.note} /></div>}</div>)}</div>}
          {step && (
            <form style={{ display: 'grid', gap: 10, marginTop: 22, maxWidth: 560 }}><div className="mono mut">Your review ({step === 'final' ? 'main admin' : step})</div>
              <textarea name="note" rows={2} maxLength={1000} placeholder="Note (needed if you send it back or reject)" aria-label="Review note" />
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}><button className="pb pri" name="decision" value="approved" formAction={reviewRequest.bind(null, base, r.id, r.version, step)}>Approve</button><button className="pb" name="decision" value="returned" formAction={reviewRequest.bind(null, base, r.id, r.version, step)}>Send back</button><button className="pb" style={{ color: 'var(--no)' }} name="decision" value="rejected" formAction={reviewRequest.bind(null, base, r.id, r.version, step)}>Reject</button></div></form>)}
          {canPay(r, me) && <form action={payRequest.bind(null, base, r.id)} style={{ display: 'grid', gap: 10, marginTop: 22, maxWidth: 560 }}><div className="mono mut">Record the payment</div><div style={{ display: 'flex', gap: 10 }}><input name="amount" inputMode="decimal" defaultValue={(r.amount / 100).toFixed(2)} aria-label={`Amount paid (${currency})`} /><input name="ref" required minLength={4} maxLength={80} placeholder="Payment reference" aria-label="Payment reference" /></div><button className="pb pri" style={{ justifySelf: 'start' }}>Record payment</button><span className="mut" style={{ fontSize: 12 }}>The reference must be new. Someone else in finance reconciles it next.</span></form>}
          {canReconcile(r, me) && <form action={reconcileRequest.bind(null, base, r.id)} style={{ display: 'grid', gap: 10, marginTop: 22, maxWidth: 560 }}><div className="mono mut">Reconcile</div><div className="mut" style={{ fontSize: 13 }}>Check the payment against the bank record.{r.paidAmount !== r.amount ? ' The amount paid differs from the amount approved, so explain why.' : ''}</div><input name="note" maxLength={1000} placeholder={r.paidAmount !== r.amount ? 'Why the amounts differ (required)' : 'Note (optional)'} aria-label="Reconciliation note" required={r.paidAmount !== r.amount} /><button className="pb pri" style={{ justifySelf: 'start' }}>Mark as reconciled</button></form>}
          {editable && (
            <details style={{ marginTop: 22 }}><summary className="pb" style={{ display: 'inline-flex' }}>Change this request</summary>
              <form action={editRequest.bind(null, base, r.id)} style={{ display: 'grid', gap: 10, marginTop: 12, maxWidth: 560 }}>
                <input name="title" defaultValue={r.title} required minLength={3} maxLength={120} aria-label="Title" /><input name="amount" inputMode="decimal" defaultValue={(r.amount / 100).toFixed(2)} aria-label={`Amount (${currency})`} /><input name="category" defaultValue={r.category} aria-label="Category" /><input name="vendor" defaultValue={r.vendor} placeholder="Vendor" aria-label="Vendor" /><input name="needed_by" type="date" defaultValue={r.neededBy ?? ''} aria-label="Needed by" /><textarea name="details" rows={3} defaultValue={r.details} aria-label="Details" />
                <button className="pb pri" style={{ justifySelf: 'start' }}>Save and send back to finance</button><span className="mut" style={{ fontSize: 12 }}>Changing a request starts its reviews again.</span></form></details>)}
          {editable && <details style={{ marginTop: 12 }}><summary className="mut" style={{ cursor: 'pointer', fontSize: 13 }}>Cancel this request</summary><form action={cancelRequest.bind(null, base, r.id)} style={{ marginTop: 8 }}><button className="pb" style={{ color: 'var(--no)' }}>Yes, cancel it</button></form></details>}
        </div>)}
    </div>
  );
}
