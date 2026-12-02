import { createClient } from '@/lib/supabase/server';
import SellerDashboardView from '@/components/SellerDashboardView';
import { applyAsSeller } from './actions';

export default async function SellerHome({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: vendor } = await supabase.from('vendors').select('id, display_name, status, review_note').eq('user_id', user!.id).maybeSingle();

  if (!vendor) return (
    <div style={{ maxWidth: 600 }}>
      <h1 style={{ fontSize: 46, lineHeight: 1.05 }}>Tell us about you</h1>
      <p className="mut">Our team reviews every seller before they can list templates.</p>
      {sp.error && <p role="alert" style={{ color: 'var(--no)' }}>Please check the details. A website, if given, must start with https://.</p>}
      <form action={applyAsSeller} className="t" style={{ marginTop: 20 }}>
        <label htmlFor="name" className="mut" style={{ fontSize: 13 }}>Name or studio shown to buyers</label><input id="name" name="name" required minLength={2} maxLength={60} />
        <label htmlFor="bio" className="mut" style={{ fontSize: 13 }}>About you (optional)</label><textarea id="bio" name="bio" rows={4} maxLength={1000} />
        <label htmlFor="website" className="mut" style={{ fontSize: 13 }}>Website or portfolio (optional)</label><input id="website" name="website" type="url" placeholder="https://" />
        <button className="btn pri" type="submit">Send application</button>
      </form>
    </div>
  );
  if (vendor.status !== 'approved') return (
    <div style={{ maxWidth: 600 }}>
      <h1 style={{ fontSize: 46, lineHeight: 1.05 }}>{vendor.status === 'pending' ? 'Application received' : vendor.status === 'suspended' ? 'Account paused' : 'Application not approved'}</h1>
      <div className="t" role="status" style={{ marginTop: 20 }}>
        {vendor.status === 'pending' ? <p style={{ margin: 0 }}>Thank you, {vendor.display_name}. Our team is reviewing your application. You can add templates as soon as it is approved.</p>
          : <p style={{ margin: 0 }}>{vendor.status === 'suspended' ? 'Your seller account is paused.' : 'Your application was not approved.'} Contact the ADITH team if you have questions.</p>}
        {vendor.review_note && <p className="mut" style={{ margin: '12px 0 0' }}>Note from the team: {vendor.review_note}</p>}
      </div>
    </div>
  );

  const since = new Date(Date.now() - 14 * 86400000).toISOString();
  const [{ data: templates }, { count: inqTotal }, { data: recent }, { data: spark }] = await Promise.all([
    supabase.from('templates').select('id, title, status, price_cents, review_note, code_path').eq('vendor_id', vendor.id).order('created_at', { ascending: false }),
    supabase.from('template_inquiries').select('*', { count: 'exact', head: true }).eq('vendor_id', vendor.id),
    supabase.from('template_inquiries').select('id, name, created_at, templates(title)').eq('vendor_id', vendor.id).order('created_at', { ascending: false }).limit(5),
    supabase.from('template_inquiries').select('created_at').eq('vendor_id', vendor.id).gte('created_at', since),
  ]);
  return <SellerDashboardView name={vendor.display_name} templates={templates ?? []} inqTotal={inqTotal ?? 0} recent={recent ?? []} spark={spark ?? []} error={!!sp.error} />;
}
