import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Developer terms — ADITH' };

export default function DeveloperTerms() {
  return (
    <div className="docs">
      <span className="dc-beta">Legal · Beta draft</span>
      <h1>Developer terms of service</h1>
      <p>Last updated 14 December 2026. These terms govern use of the ADITH developer platform, including Dex by ADITH sign-in, the developer console, API keys and webhooks. <strong>The platform is in beta.</strong> ADITH team: review with qualified counsel before public launch.</p>

      <h2>1. Beta status</h2>
      <p>During beta the platform is free and provided as-is. Features, limits and APIs may change. We will give reasonable notice of breaking changes in the console or docs. Billing is not switched on; when paid plans launch, pricing will be published before any charge, and you will never be charged without explicitly upgrading.</p>

      <h2>2. Your account and keys</h2>
      <p>You sign in with a Dex account and are responsible for activity under it. Keep client secrets and live API keys confidential, store them server-side, and rotate them if exposed. You are responsible for your team members' access and roles.</p>

      <h2>3. Acceptable use</h2>
      <ul>
        <li>No spam, phishing, impersonation, or deceptive consent screens.</li>
        <li>No attempting to bypass rate limits, quotas, authentication or other security controls.</li>
        <li>No collecting user credentials on Dex's behalf or mimicking Dex sign-in pages.</li>
        <li>No unlawful content or activity, and no infringing others' rights.</li>
        <li>Respect users' privacy: request only the scopes and data your app needs.</li>
      </ul>

      <h2>4. Rate limits and quotas</h2>
      <p>Plans include monthly active user (MAU) quotas and resource limits shown in the console. During beta these are soft limits with warnings. After billing launches, exceeding a quota may require an upgrade or incur published overage pricing. We may throttle abusive traffic to protect the platform.</p>

      <h2>5. Your data and your users' data</h2>
      <p>You own your app data. For personal data of your users processed through ADITH, you are the data controller and ADITH acts as your processor, handling data only to provide the service. You must have a lawful basis and a privacy policy for your users. See the <Link href="/legal/privacy">privacy policy</Link>.</p>

      <h2>6. Availability</h2>
      <p>Beta availability targets are described in the <Link href="/legal/sla">SLA &amp; beta terms</Link>. No uptime guarantee applies during beta.</p>

      <h2>7. Suspension and termination</h2>
      <p>We may suspend apps or keys that violate these terms or threaten platform security, with notice where practical. You may stop using the platform and delete your apps at any time.</p>

      <h2>8. Liability</h2>
      <p>To the maximum extent permitted by law, ADITH is not liable for indirect or consequential losses arising from beta use. Nothing limits liability that cannot be limited by law.</p>

      <h2>9. Changes</h2>
      <p>We may update these terms. Material changes will be announced in the console or by email before they take effect.</p>
    </div>
  );
}
