import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Privacy policy — ADITH' };

export default function Privacy() {
  return (
    <div className="docs">
      <span className="dc-beta">Legal · Beta draft</span>
      <h1>Privacy policy</h1>
      <p>Last updated 14 December 2026. This policy covers the ADITH developer platform and Dex by ADITH accounts. ADITH team: review with qualified counsel before public launch.</p>

      <h2>What we collect</h2>
      <ul>
        <li><strong>Dex account data:</strong> name, email, and authentication data needed to sign you in (passwords are hashed; passkey public keys and recovery-code hashes are stored, never the secrets themselves).</li>
        <li><strong>Developer data:</strong> apps you create, redirect URLs, API key prefixes and hashes, webhook endpoints, team invitations, and audit logs.</li>
        <li><strong>Usage data:</strong> events your app sends for metering (event name, your user reference, timestamp), sign-in and security events, and basic technical logs.</li>
      </ul>

      <h2>How we use it</h2>
      <p>To operate sign-in and the console, meter usage against plan quotas, secure accounts (rate limiting, lockout, audit), deliver webhooks, and improve reliability. We do not sell personal data.</p>

      <h2>Developers and their users</h2>
      <p>When an app uses Sign in with Dex, the app receives only the claims the user consents to (for example name and email). The developer is responsible for their own privacy policy and lawful basis for processing their users' data.</p>

      <h2>Retention and deletion</h2>
      <p>Account data is kept while your account exists. You can download your data and delete your Dex account from Dex account settings. Deleted app keys and webhooks stop working immediately.</p>

      <h2>Security</h2>
      <p>Secrets and API keys are stored hashed and shown once. Traffic is encrypted in transit. Access to production data is restricted to the ADITH team.</p>

      <h2>Your rights</h2>
      <p>You may request access, correction or deletion of your personal data through Dex account settings or by contacting ADITH. We respond within a reasonable time.</p>

      <h2>Contact</h2>
      <p>Questions about privacy: contact ADITH through the website contact page.</p>
    </div>
  );
}
