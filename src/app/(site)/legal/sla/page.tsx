import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'SLA & beta terms — ADITH' };

export default function Sla() {
  return (
    <div className="docs">
      <span className="dc-beta">Legal · Beta draft</span>
      <h1>SLA &amp; beta terms</h1>
      <p>Last updated 14 December 2026.</p>

      <h2>Beta service levels</h2>
      <p>During beta ADITH targets high availability on a best-effort basis but makes <strong>no uptime guarantee</strong> and offers no service credits. Live status is published at <a href="https://adith-id.onrender.com/status">the Dex status page</a> with real component checks.</p>

      <h2>Planned maintenance</h2>
      <p>We aim to announce maintenance that may affect sign-in in advance through the console or status page, and to schedule it at low-traffic times.</p>

      <h2>Support during beta</h2>
      <p>Support is provided by the ADITH team on a best-effort basis through the website contact page. Security issues are prioritised.</p>

      <h2>When paid plans launch</h2>
      <p>Paid tiers will publish an uptime commitment, support response targets and any service-credit terms before billing is switched on. Beta users will be told in advance and will not be charged without explicitly upgrading.</p>

      <h2>Data protection during beta</h2>
      <p>We apply the security practices described in the privacy policy and developer terms. Because beta infrastructure is still being hardened, do not rely on ADITH as your only copy of critical data during beta — keep your own backups of app data.</p>
    </div>
  );
}
