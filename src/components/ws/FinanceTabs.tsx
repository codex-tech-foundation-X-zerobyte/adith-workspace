import { money, moneyShort, type Budget, type Alloc, type Renewal } from '@/lib/financeData';
import { addAllocation, addFinanceMember, addRenewal, archiveBudget, archiveRenewal, createBudget, removeAllocation, removeFinanceMember, setCurrency } from '@/app/finance-actions';

type Co = { id: string; name: string; accent: string };
type Dep = { id: string; name: string; companyId: string };
const CATS = ['general', 'equipment', 'software', 'travel', 'services', 'marketing', 'training', 'utilities'];
const Field = ({ id, label, children }: { id: string; label: string; children: React.ReactNode }) => <><label className="mono mut" htmlFor={id}>{label}</label>{children}</>;
const bar = (b: { amount: number; paid: number; reconciled: number; pending: number; approved: number }) => { const spent = b.paid + b.reconciled, com = b.pending + b.approved, used = spent + com; return { spent, com, used, over: used > b.amount, pct: b.amount ? Math.min(100, (spent / b.amount) * 100) : 0, pct2: b.amount ? Math.min(100 - Math.min(100, (spent / b.amount) * 100), (com / b.amount) * 100) : 0 }; };
export const Bar = ({ b }: { b: Parameters<typeof bar>[0] }) => { const x = bar(b); return <div className="pg" style={{ height: 8, display: 'flex', background: 'var(--tx)' }} role="img" aria-label={`${Math.round((x.used / (b.amount || 1)) * 100)} percent used or committed`}><i style={{ width: `${x.pct}%`, background: x.over ? 'var(--no)' : 'var(--ac)', display: 'block', height: '100%' }} /><i style={{ width: `${x.pct2}%`, background: x.over ? 'var(--no)' : 'var(--ac)', opacity: .35, display: 'block', height: '100%' }} /></div>; };

export function BudgetsTab({ back, currency, budgets, companies, departments, canCreate }: { back: string; currency: string; budgets: Budget[]; companies: Co[]; departments: Dep[]; canCreate: boolean }) {
  return (
    <div className="g2 stg" style={{ alignItems: 'start' }}>
      <div className="gl" style={{ padding: '6px 0', overflowX: 'auto' }}>
        <div className="tr mono mut" style={{ borderTop: 0, fontSize: 11, gridTemplateColumns: '2fr 1fr 1fr 1fr 1fr', minWidth: 620 }}><span>Budget</span><span>Amount</span><span>Spent</span><span>Committed</span><span>Left</span></div>
        {budgets.map((b) => { const x = bar(b); return (
          <div key={b.id} className="tr" style={{ gridTemplateColumns: '2fr 1fr 1fr 1fr 1fr', minWidth: 620, alignItems: 'start' }}>
            <span><div>{b.name}{x.over && <span className="chip" style={{ color: 'var(--no)', marginLeft: 8 }}>Over</span>}</div><div className="mut" style={{ fontSize: 12 }}>{b.company} · {b.dept || 'All departments'} · {b.category || 'any category'} · {b.period} from {b.startsOn}</div><div style={{ marginTop: 8 }}><Bar b={b} /></div>{canCreate && <form action={archiveBudget.bind(null, back, b.id)} style={{ marginTop: 6 }}><button className="mut" style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', fontSize: 12, textDecoration: 'underline' }}>Archive</button></form>}</span>
            <span>{money(b.amount, currency)}</span><span>{money(x.spent, currency)}</span><span>{money(x.com, currency)}</span><span style={{ color: x.over ? 'var(--no)' : undefined }}>{money(b.amount - x.used, currency)}</span>
          </div>); })}
        {budgets.length === 0 && <div className="mut" style={{ padding: '14px 22px 20px', fontSize: 14 }}>No budgets yet.</div>}
      </div>
      <div className="gl cd">
        <h3 style={{ fontSize: 19 }}>New budget</h3>
        {canCreate ? (
          <form action={createBudget.bind(null, back)} style={{ display: 'grid', gap: 10, marginTop: 12 }}>
            <Field id="bn" label="Name"><input id="bn" name="name" required minLength={2} maxLength={80} placeholder="Engineering equipment" /></Field>
            <Field id="bc" label="Company"><select id="bc" name="company_id" required>{companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
            <Field id="bd" label="Department (optional)"><select id="bd" name="department_id"><option value="">All departments</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
            <Field id="bk" label="Category (optional)"><input id="bk" name="category" list="cats" placeholder="Any category" /></Field><datalist id="cats">{CATS.map((c) => <option key={c} value={c} />)}</datalist>
            <Field id="bp" label="Period"><select id="bp" name="period" defaultValue="month"><option value="month">Month</option><option value="quarter">Quarter</option><option value="year">Year</option></select></Field>
            <Field id="bs" label="Starts on"><input id="bs" name="starts_on" type="date" /></Field>
            <Field id="ba" label={`Amount (${currency})`}><input id="ba" name="amount" inputMode="decimal" required placeholder="2,000,000" /></Field>
            <button className="pb pri" type="submit">Add budget</button>
            <p className="mut" style={{ fontSize: 12, margin: 0 }}>Budgets warn when a request would go over. They never block an approval.</p>
          </form>) : <p className="mut" style={{ fontSize: 14 }}>Only a finance manager can add budgets.</p>}
      </div>
    </div>
  );
}

export function Matrix({ companies, allocs, currency }: { companies: Co[]; allocs: Alloc[]; currency: string }) {
  const sum = (a: string, b: string) => allocs.filter((x) => x.from === a && x.to === b).reduce((n, x) => n + x.amount, 0);
  return (
    <div style={{ overflowX: 'auto' }}>
      <div className="tr mono mut" style={{ borderTop: 0, fontSize: 11, gridTemplateColumns: `1.4fr repeat(${companies.length}, 1fr)`, minWidth: 420 }}><span>From</span>{companies.map((c) => <span key={c.id}>To {c.name.split(' ')[0]}</span>)}</div>
      {companies.map((r) => <div key={r.id} className="tr" style={{ gridTemplateColumns: `1.4fr repeat(${companies.length}, 1fr)`, minWidth: 420 }}><span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><i className="dot" style={{ background: r.accent }} />{r.name}</span>{companies.map((c) => <span key={c.id} className={r.id === c.id ? 'mut' : ''}>{r.id === c.id ? '—' : sum(r.id, c.id) ? moneyShort(sum(r.id, c.id), currency) : '–'}</span>)}</div>)}
    </div>
  );
}

export function AllocationTab({ back, currency, companies, allocs, payers }: { back: string; currency: string; companies: Co[]; allocs: Alloc[]; payers: Co[] }) {
  return (
    <div className="g2 stg" style={{ alignItems: 'start' }}>
      <div style={{ display: 'grid', gap: 16 }}>
        <div className="gl" style={{ padding: '6px 0' }}><Matrix companies={companies} allocs={allocs} currency={currency} /></div>
        <div className="gl cd"><h3 style={{ fontSize: 19 }}>History</h3>
          {allocs.map((a) => <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '11px 0', borderTop: '1px solid var(--gb)', fontSize: 14 }}><span>{a.fromName} to {a.toName}<span className="mut" style={{ fontSize: 12 }}> · {a.period}{a.note ? ` · ${a.note}` : ''}</span></span><span style={{ display: 'flex', gap: 10, alignItems: 'center' }}>{money(a.amount, currency)}{payers.some((p) => p.id === a.from) && <form action={removeAllocation.bind(null, back, a.id)}><button className="mut" style={{ background: 'none', border: 0, cursor: 'pointer', fontSize: 12, textDecoration: 'underline' }}>Remove</button></form>}</span></div>)}
          {allocs.length === 0 && <div className="mut" style={{ fontSize: 14, marginTop: 10 }}>Nothing has been allocated between companies yet.</div>}</div>
      </div>
      <div className="gl cd"><h3 style={{ fontSize: 19 }}>Record an allocation</h3>
        {payers.length ? (
          <form action={addAllocation.bind(null, back)} style={{ display: 'grid', gap: 10, marginTop: 12 }}>
            <Field id="af" label="Paid by"><select id="af" name="from">{payers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
            <Field id="at" label="On behalf of"><select id="at" name="to">{companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
            <Field id="am" label={`Amount (${currency})`}><input id="am" name="amount" inputMode="decimal" required /></Field>
            <Field id="ap" label="Period"><input id="ap" name="period" placeholder="2026-12" maxLength={20} /></Field>
            <Field id="an" label="Note (optional)"><input id="an" name="note" maxLength={300} /></Field>
            <button className="pb pri" type="submit">Record</button></form>) : <p className="mut" style={{ fontSize: 14 }}>Only the finance manager of the paying company can record an allocation.</p>}
      </div>
    </div>
  );
}

export function RenewalsTab({ back, currency, renewals, companies, canAdd }: { back: string; currency: string; renewals: Renewal[]; companies: Co[]; canAdd: boolean }) {
  const days = (d: string) => Math.ceil((new Date(d + 'T00:00:00Z').getTime() - Date.now()) / 86400000);
  return (
    <div className="g2 stg" style={{ alignItems: 'start' }}>
      <div className="gl cd"><h3 style={{ fontSize: 19 }}>Renewals</h3>
        {renewals.map((r) => { const n = days(r.nextDue); return (
          <div key={r.id} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '12px 0', borderTop: '1px solid var(--gb)', fontSize: 14 }}>
            <span style={{ flex: 1 }}><div>{r.name}{r.critical && <span className="chip" style={{ color: 'var(--no)', marginLeft: 8 }}>Critical</span>}</div><div className="mut" style={{ fontSize: 12 }}>{r.company} · {r.frequency} · {money(r.amount, currency)}</div></span>
            <span style={{ color: n < 0 ? 'var(--no)' : n <= 14 ? '#F5B544' : undefined, textAlign: 'right' }}>{r.nextDue}<div className="mut" style={{ fontSize: 12 }}>{n < 0 ? `${-n} days overdue` : n === 0 ? 'today' : `in ${n} days`}</div></span>
            {canAdd && <form action={archiveRenewal.bind(null, back, r.id)}><button className="pb" style={{ height: 30 }}>Done</button></form>}
          </div>); })}
        {renewals.length === 0 && <div className="mut" style={{ fontSize: 14, marginTop: 10 }}>No renewals tracked yet.</div>}</div>
      <div className="gl cd"><h3 style={{ fontSize: 19 }}>Add a renewal</h3>
        {canAdd ? (
          <form action={addRenewal.bind(null, back)} style={{ display: 'grid', gap: 10, marginTop: 12 }}>
            <Field id="rn" label="Name"><input id="rn" name="name" required minLength={2} maxLength={100} placeholder="Domain and hosting" /></Field>
            <Field id="rc" label="Company"><select id="rc" name="company_id">{companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
            <Field id="ra" label={`Amount (${currency})`}><input id="ra" name="amount" inputMode="decimal" required /></Field>
            <Field id="rf" label="How often"><select id="rf" name="frequency" defaultValue="yearly"><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option><option value="yearly">Yearly</option></select></Field>
            <Field id="rd" label="Next due"><input id="rd" name="next_due" type="date" required /></Field>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}><input type="checkbox" name="critical" style={{ width: 18, height: 18, padding: 0, flex: 'none' }} /> Critical (the business stops without it)</label>
            <button className="pb pri" type="submit">Add</button>
            <p className="mut" style={{ fontSize: 12, margin: 0 }}>Due dates show here and on Overview. Reminders are not emailed yet.</p></form>) : <p className="mut" style={{ fontSize: 14 }}>Only company admins and finance managers can add renewals.</p>}
      </div>
    </div>
  );
}

export function TeamTab({ back, currency, members, companies, log }: { back: string; currency: string; members: { id: string; name: string; company: string; role: string }[]; companies: Co[]; log: { id: string; table_name: string; action: string; at: string }[] }) {
  return (
    <div className="g2 stg" style={{ alignItems: 'start' }}>
      <div style={{ display: 'grid', gap: 16 }}>
        <div className="gl cd"><h3 style={{ fontSize: 19 }}>Finance team</h3>
          <p className="mut" style={{ fontSize: 13, margin: '6px 0 0' }}>Officers review requests and reconcile payments. Managers also set budgets and record payments. HQ always has the final say.</p>
          {members.map((m) => <div key={m.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '11px 0', borderTop: '1px solid var(--gb)', fontSize: 14, marginTop: 4 }}><span>{m.name}<span className="mut" style={{ fontSize: 12 }}> · {m.company} · {m.role === 'manager' ? 'Manager' : 'Officer'}</span></span><form action={removeFinanceMember.bind(null, back, m.id)}><button className="pb" style={{ height: 30, color: 'var(--no)' }}>Remove</button></form></div>)}
          {members.length === 0 && <div className="mut" style={{ fontSize: 14, marginTop: 10 }}>No one is on the finance team yet. Only HQ can do finance work until you add people.</div>}</div>
        <div className="gl cd"><h3 style={{ fontSize: 19 }}>Recent changes</h3>{log.map((l) => <div key={l.id} className="mut" style={{ fontSize: 13, padding: '7px 0', borderTop: '1px solid var(--gb)' }}>{l.action} · {l.table_name.replace('finance_', '')} · {new Date(l.at).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' })}</div>)}{log.length === 0 && <div className="mut" style={{ fontSize: 14, marginTop: 8 }}>Nothing yet.</div>}</div>
      </div>
      <div style={{ display: 'grid', gap: 16 }}>
        <form action={addFinanceMember.bind(null, back)} className="gl cd" style={{ display: 'grid', gap: 10 }}><h3 style={{ fontSize: 19 }}>Add someone</h3>
          <Field id="te" label="Their email (they need an account)"><input id="te" name="email" type="email" required /></Field>
          <Field id="tc" label="For"><select id="tc" name="company_id"><option value="">The whole group</option>{companies.map((c) => <option key={c.id} value={c.id}>{c.name} only</option>)}</select></Field>
          <Field id="tr" label="Role"><select id="tr" name="role"><option value="officer">Officer</option><option value="manager">Manager</option></select></Field>
          <button className="pb pri" type="submit">Add</button></form>
        <form action={setCurrency.bind(null, back)} className="gl cd" style={{ display: 'grid', gap: 10 }}><h3 style={{ fontSize: 19 }}>Group currency</h3>
          <Field id="cu" label="Three letter code"><input id="cu" name="currency" defaultValue={currency} maxLength={3} required style={{ textTransform: 'uppercase' }} /></Field>
          <button className="pb" type="submit">Save</button><p className="mut" style={{ fontSize: 12, margin: 0 }}>Every amount is in this one currency. Changing it relabels amounts; it does not convert them.</p></form>
      </div>
    </div>
  );
}
